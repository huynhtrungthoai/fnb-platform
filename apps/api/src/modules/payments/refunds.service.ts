import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { isRefundFlagCode } from '@fnb/contract';
import { getLineRefundAmount } from '@fnb/pos-core';

import {
  provisionalCodeOf,
  requireDevice,
  violation,
} from '../../common/commands/command-context.js';
import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { PermissionGate } from '../approvals/permission-gate.js';
import { AuditService } from '../audit/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { DocumentNumbersService } from '../branches/document-numbers.service.js';
import { CashLedgerService } from '../cash/cash-ledger.service.js';
import { OrderSettlementService } from '../orders/order-settlement.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { RefundAlertsService } from './refund-alerts.service.js';
import { refundItems, refunds } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database } from '../../db/database.js';
import type { OrderAggregate } from '../orders/orders.repository.js';
import type { CreateRefund, FlaggedRefund, Order, Refund } from '@fnb/contract';

/** One line of a refund with its money. */
interface RefundLine {
  itemId: string;
  quantity: number;
  amount: number;
}

/** How a refund is checked against what is left of the order (D-62). */
export interface RefundOptions {
  /** Session of the device the cash leaves (the command's `cashSessionId`). */
  sessionId?: string | null;
  /**
   * D-62: a command the device sent online and waits on before the cash moves. A refund above
   * what is left then refuses it, as an online request, instead of being recorded and flagged.
   */
  isOnline?: boolean;
  /**
   * Cash the device gave back, from `planRefund`. Offline, when it is above what the server
   * finds left (another device refunded first), the cash already left the drawer: the refund is
   * booked at this amount and flagged so the drawer matches (D-62).
   */
  deviceAmount?: number | null;
  /**
   * D-65: the server rejected this command online, the device never got the answer and gave the
   * cash. It is recorded like an offline command and flagged `REFUND_AFTER_REJECT`.
   */
  afterReject?: { rejectedCode: string | null };
}

/**
 * The lines a refund gives back and their money (12, "Hoàn một phần"): each line at its share
 * of the order, `getLineRefundAmount`, so successive refunds add up to the line exactly.
 * `items: null` takes what is left of every line. `excess` gets a line above what is left.
 */
export function refundLines(
  excess: (error: AppError) => void,
  aggregate: OrderAggregate,
  items: CreateRefund['items'],
): RefundLine[] {
  const wanted =
    items ??
    aggregate.items
      .filter((item) => item.status !== 'voided' && item.refundedQuantity < item.quantity)
      .map((item) => ({ itemId: item.id, quantity: item.quantity - item.refundedQuantity }));
  return wanted.flatMap((line) => {
    const item = aggregate.items.find((row) => row.id === line.itemId);
    if (!item) {
      throw notFound('order_item', line.itemId);
    }
    const left = item.quantity - item.refundedQuantity;
    const quantity = Math.min(line.quantity, left);
    if (line.quantity > left || item.status === 'voided') {
      excess(
        new AppError('REFUND_QUANTITY_INVALID', 'More than is left on the line', {
          params: { itemId: item.id, left },
        }),
      );
    }
    if (quantity <= 0) {
      return [];
    }
    return [
      {
        itemId: item.id,
        quantity,
        amount: getLineRefundAmount(
          { total: item.lineTotal },
          item.quantity,
          item.refundedQuantity,
          quantity,
        ),
      },
    ];
  });
}

/**
 * Refunds of paid orders (POS-23, PAY-20, 22). Needs `order.refund`; the group's
 * `max_refund_amount` caps what one order may get back, above it a holder approves. Phase 1 gives
 * cash back from the drawer of the device's open session and books it to the cash book.
 */
@Injectable()
export class RefundsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly settlement: OrderSettlementService,
    private readonly ledger: CashLedgerService,
    private readonly branches: BranchesService,
    private readonly numbers: DocumentNumbersService,
    private readonly gate: PermissionGate,
    private readonly audit: AuditService,
    private readonly alerts: RefundAlertsService,
  ) {}

  async refund(
    context: CommandContext,
    orderId: string,
    input: CreateRefund,
    options: RefundOptions = {},
  ): Promise<Order> {
    const deviceId = requireDevice(context);
    const [existing] = await this.db.select().from(refunds).where(eq(refunds.id, input.id));
    if (existing) {
      if (existing.orderId !== orderId) {
        throw new AppError('CONFLICT', 'Another refund already has this id');
      }
      context.documentCode = existing.code;
      return this.orders.get(context.branchId, orderId);
    }
    const settings = await this.branches.getSettings(context.branchId);
    // Set inside the transaction, sent once it is committed (D-66).
    const alert: { refund: FlaggedRefund | null } = { refund: null };
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      const { order } = aggregate;
      const left = order.paidAmount - order.refundedAmount;
      // D-62: online (a request, or a command the device waits on) a refund above what is left
      // is refused, nothing is written; offline the cash already left the drawer, so it is
      // recorded and flagged.
      const isStrict =
        context.mode === 'online' || (options.isOnline === true && !options.afterReject);
      let isExcess = false;
      if (options.afterReject) {
        violation(
          context,
          new AppError('REFUND_AFTER_REJECT', 'Recorded after a rejection the device never got', {
            params: { rejectedCode: options.afterReject.rejectedCode },
          }),
        );
      }
      const excess = (error: AppError) => {
        if (isStrict) {
          throw error;
        }
        isExcess = true;
        violation(context, error);
      };
      const lines = refundLines(excess, aggregate, input.items);
      const isFull = input.items === null;
      // A full refund gives back all the money left, surcharges included; a partial one its lines.
      let amount = isFull ? left : lines.reduce((sum, line) => sum + line.amount, 0);
      if (left <= 0 || amount <= 0) {
        excess(new AppError('NOTHING_TO_REFUND', `Nothing to refund on ${orderId}`));
      }
      if (amount > left) {
        excess(
          new AppError('REFUND_EXCEEDS_PAID', 'Refund above the money left', { params: { left } }),
        );
      }
      const given = options.deviceAmount ?? null;
      if (isExcess && given !== null && given > amount) {
        // The device gave this much from its drawer; never more than the order ever took.
        amount = Math.min(given, order.paidAmount);
        violation(
          context,
          new AppError('REFUND_EXCEEDS_PAID', 'Refund above the money left', { params: { left } }),
        );
      }
      if (amount <= 0) {
        return;
      }
      const gate = await this.gate.authorize(context, 'order.refund', {
        key: 'maxRefundAmount',
        value: order.refundedAmount + amount,
      });
      const session = await this.ledger.sessionForMoney(tx, context, deviceId, options.sessionId);
      const businessDate = this.orders.businessDate(settings, context.occurredAt);
      const { code } = await this.numbers.next(tx, context.branchId, 'refund');
      context.documentCode = code;
      const flags = context.flags.filter(isRefundFlagCode);
      await tx.insert(refunds).values({
        id: input.id,
        code,
        provisionalCode: provisionalCodeOf(context, 'refund'),
        branchId: context.branchId,
        orderId,
        deviceId,
        cashSessionId: session?.id ?? null,
        method: input.method,
        amount,
        isFull,
        reason: input.reason,
        reasonId: input.reasonId,
        returnToStock: input.returnToStock,
        approvedBy: gate.approverUserId,
        isOffline: context.mode === 'offline',
        flags,
        businessDate,
        occurredAt: context.occurredAt,
        createdBy: context.actorUserId,
      });
      if (flags.length > 0) {
        alert.refund = {
          id: input.id,
          code,
          orderId,
          invoiceNumber: order.invoiceNumber,
          amount,
          cashSessionId: session?.id ?? null,
          flags,
        };
      }
      if (lines.length > 0) {
        await tx.insert(refundItems).values(
          lines.map((line) => ({
            branchId: context.branchId,
            refundId: input.id,
            orderItemId: line.itemId,
            quantity: line.quantity,
            amount: line.amount,
          })),
        );
      }
      await this.settlement.applyRefund(tx, context, aggregate, {
        refundId: input.id,
        amount,
        items: lines,
        reason: input.reason,
        approverUserId: gate.approverUserId,
        data: { reasonId: input.reasonId, returnToStock: input.returnToStock, isFull },
      });
      if (session) {
        await this.ledger.post(tx, {
          branchId: context.branchId,
          cashAccountId: session.cashAccountId,
          cashSessionId: this.ledger.bookingSessionId(session),
          kind: 'refund',
          systemCategory: 'refund',
          amount: -amount,
          sourceType: 'refund',
          sourceId: input.id,
          isOffline: context.mode === 'offline',
          businessDate,
          occurredAt: context.occurredAt,
          createdBy: context.actorUserId,
        });
      }
      await this.audit.record(
        {
          action: 'order.refund',
          actorUserId: context.actorUserId,
          branchId: context.branchId,
          deviceId: context.deviceId,
          entityType: 'order',
          entityId: orderId,
          before: { paidAmount: order.paidAmount, refundedAmount: order.refundedAmount },
          after: { refundId: input.id, code, amount, isFull, items: lines },
          metadata: {
            reason: input.reason,
            invoiceNumber: order.invoiceNumber,
            isOffline: context.mode === 'offline',
            ...(flags.length > 0 ? { flags } : {}),
            ...(options.afterReject
              ? { recordedAfterReject: { rejectedCode: options.afterReject.rejectedCode } }
              : {}),
            ...(gate.approverUserId
              ? { approval: { approverUserId: gate.approverUserId, reason: gate.reason } }
              : {}),
          },
        },
        tx,
      );
    });
    if (alert.refund) {
      // D-66: once committed, the branch's managers hear about the refund to check.
      await this.alerts.flagged({ ...alert.refund, branchId: context.branchId });
    }
    return this.orders.publish(context.branchId, orderId, context);
  }

  /** Refunds of an order of the branch, oldest first, with their lines. */
  async list(branchId: string, orderId: string): Promise<Refund[]> {
    await this.orders.get(branchId, orderId);
    const rows = await this.db
      .select()
      .from(refunds)
      .where(and(eq(refunds.orderId, orderId), eq(refunds.branchId, branchId)))
      .orderBy(asc(refunds.occurredAt), asc(refunds.id));
    const lines =
      rows.length === 0
        ? []
        : await this.db
            .select()
            .from(refundItems)
            .where(
              inArray(
                refundItems.refundId,
                rows.map((row) => row.id),
              ),
            );
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      provisionalCode: row.provisionalCode,
      orderId: row.orderId,
      cashSessionId: row.cashSessionId,
      method: row.method,
      amount: row.amount,
      isFull: row.isFull,
      reason: row.reason,
      returnToStock: row.returnToStock,
      approvedBy: row.approvedBy,
      isOffline: row.isOffline,
      items: lines
        .filter((line) => line.refundId === row.id)
        .map((line) => ({
          itemId: line.orderItemId,
          quantity: line.quantity,
          amount: line.amount,
        })),
      businessDate: row.businessDate,
      occurredAt: row.occurredAt.toISOString(),
      createdBy: row.createdBy,
    }));
  }
}
