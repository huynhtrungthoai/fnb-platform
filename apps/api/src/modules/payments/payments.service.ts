import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';

import { cashPaymentRounding, cashRoundingFromBranch } from '@fnb/pos-core';

import { requireDevice, violation } from '../../common/commands/command-context.js';
import { AppError } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { BranchesService } from '../branches/branches.service.js';
import { CashLedgerService } from '../cash/cash-ledger.service.js';
import { OrderSettlementService } from '../orders/order-settlement.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { branchPaymentMethods, payments } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { CreatePayment, Order, Payment, PaymentMethod } from '@fnb/contract';

/** A payment row. */
export type PaymentRow = typeof payments.$inferSelect;

/** Converts a payment row to the response shape. */
export function toPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    orderId: row.orderId,
    branchId: row.branchId,
    deviceId: row.deviceId,
    cashSessionId: row.cashSessionId,
    method: row.method,
    amount: row.amount,
    tendered: row.tendered,
    changeAmount: row.changeAmount,
    tipAmount: row.tipAmount,
    roundingAmount: row.roundingAmount,
    reference: row.reference,
    isUnreconciled: row.isUnreconciled,
    isOffline: row.isOffline,
    businessDate: row.businessDate,
    occurredAt: row.occurredAt.toISOString(),
    createdBy: row.createdBy,
  };
}

/** Methods that wait for M5 (QR gateway). */
const UNAVAILABLE_METHODS = new Set<PaymentMethod>(['qr']);

/**
 * Payments of orders (PAY-01 → 05). Money is taken on a device with an open cashier session
 * ("Phải có ca thu ngân đang mở mới thanh toán được"); every payment is booked to the cash book:
 * cash to the session's drawer, other methods to the fund set for the method or the branch's
 * first bank account (14). The cash payment that settles the order is rounded up to the branch
 * step (POS-15, D-46): the device sends `roundingAmount` and the server recomputes it.
 */
@Injectable()
export class PaymentsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly settlement: OrderSettlementService,
    private readonly ledger: CashLedgerService,
    private readonly branches: BranchesService,
  ) {}

  /**
   * Takes one payment. `sessionId` names the session an offline command was taken in; online
   * the device's open session is used.
   */
  async take(
    context: CommandContext,
    orderId: string,
    input: CreatePayment,
    options: { sessionId?: string | null; queueNumber?: number | null } = {},
  ): Promise<Order> {
    const deviceId = requireDevice(context);
    const [existing] = await this.db.select().from(payments).where(eq(payments.id, input.id));
    if (existing) {
      // A retried payment: the money was already counted once.
      if (existing.orderId !== orderId) {
        throw new AppError('CONFLICT', 'Another payment already has this id');
      }
      return this.orders.get(context.branchId, orderId);
    }
    const settings = await this.branches.getSettings(context.branchId);
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      const { order } = aggregate;
      const methodRow = await this.methodSetting(tx, context.branchId, input.method);
      if (UNAVAILABLE_METHODS.has(input.method) || methodRow?.isEnabled === false) {
        violation(
          context,
          new AppError('PAYMENT_METHOD_UNAVAILABLE', `${input.method} is not taken here`, {
            params: { method: input.method },
          }),
        );
      }
      const isPayable =
        order.status !== 'voided' &&
        (order.paymentStatus === 'unpaid' || order.paymentStatus === 'partially_paid');
      if (!isPayable) {
        violation(context, new AppError('ORDER_NOT_PAYABLE', `Order ${order.id} takes no money`));
      }
      const due = Math.max(order.total - order.paidAmount, 0);
      if (input.amount > due) {
        violation(
          context,
          new AppError('PAYMENT_EXCEEDS_DUE', 'Payment above what is due', { params: { due } }),
        );
      }
      const isCash = input.method === 'cash';
      const rounding = cashPaymentRounding(
        { method: input.method, amount: input.amount, due },
        cashRoundingFromBranch(settings),
      );
      if (input.roundingAmount !== rounding) {
        // Offline the device's number is kept: the customer already paid it (12, step 9).
        violation(
          context,
          new AppError('PAYMENT_ROUNDING_MISMATCH', 'Cash rounding differs from the branch rule', {
            params: { roundingAmount: rounding },
          }),
        );
      }
      const roundingAmount = isCash ? input.roundingAmount : 0;
      const tendered = isCash ? input.tendered : null;
      if (tendered !== null && tendered < input.amount + roundingAmount + input.tipAmount) {
        violation(context, new AppError('CASH_TENDERED_TOO_LOW', 'Not enough cash handed over'));
      }
      const session = await this.ledger.sessionForMoney(tx, context, deviceId, options.sessionId);
      const businessDate = this.orders.businessDate(settings, context.occurredAt);
      await tx.insert(payments).values({
        id: input.id,
        branchId: context.branchId,
        orderId,
        deviceId,
        cashSessionId: session?.id ?? null,
        method: input.method,
        amount: input.amount,
        tendered,
        changeAmount:
          tendered === null
            ? 0
            : Math.max(tendered - input.amount - roundingAmount - input.tipAmount, 0),
        tipAmount: input.tipAmount,
        roundingAmount,
        reference: input.reference,
        isUnreconciled: input.method === 'bank_transfer',
        isOffline: context.mode === 'offline',
        businessDate,
        occurredAt: context.occurredAt,
        createdBy: context.actorUserId,
      });
      await this.settlement.applyPayment(tx, context, aggregate, {
        paymentId: input.id,
        method: input.method,
        amount: input.amount,
        tipAmount: input.tipAmount,
        roundingAmount,
        cashSessionId: session?.id ?? null,
        businessDate,
        deviceQueueNumber: options.queueNumber ?? null,
        kitchenTickets: input.kitchenTickets,
      });
      const accountId = isCash
        ? session?.cashAccountId
        : (methodRow?.cashAccountId ??
          (await this.ledger.defaultBankAccount(context.branchId, tx))?.id);
      if (accountId) {
        const base = {
          branchId: context.branchId,
          cashAccountId: accountId,
          cashSessionId: isCash ? this.ledger.bookingSessionId(session) : null,
          sourceType: 'payment',
          sourceId: input.id,
          isOffline: context.mode === 'offline',
          businessDate,
          occurredAt: context.occurredAt,
          createdBy: context.actorUserId,
        };
        // The rounding is cash that went into the drawer with the sale (RPT-15 reads it from the
        // payment), so the drawer's expected cash matches what was counted.
        await this.ledger.post(tx, {
          ...base,
          kind: 'sale',
          systemCategory: 'sale',
          amount: input.amount + roundingAmount,
        });
        if (input.tipAmount > 0) {
          await this.ledger.post(tx, {
            ...base,
            kind: 'tip',
            systemCategory: 'tip',
            amount: input.tipAmount,
          });
        }
      }
    });
    return this.orders.publish(context.branchId, orderId, context);
  }

  /** Payments of an order of the branch, oldest first. */
  async list(branchId: string, orderId: string): Promise<Payment[]> {
    await this.orders.get(branchId, orderId);
    const rows = await this.db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, orderId), eq(payments.branchId, branchId)))
      .orderBy(asc(payments.occurredAt), asc(payments.id));
    return rows.map(toPayment);
  }

  private async methodSetting(tx: Executor, branchId: string, method: PaymentMethod) {
    const [row] = await tx
      .select()
      .from(branchPaymentMethods)
      .where(
        and(eq(branchPaymentMethods.branchId, branchId), eq(branchPaymentMethods.method, method)),
      );
    return row;
  }
}
