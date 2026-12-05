import { Inject, Injectable } from '@nestjs/common';

import { canEditOrder, getItemVoidRequirement, transitionOrder } from '@fnb/pos-core';

import { notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { PermissionGate } from '../approvals/permission-gate.js';
import { AuditService } from '../audit/audit.service.js';
import { linesOf } from './order-mapper.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { GateResult } from '../approvals/permission-gate.js';
import type { OrderAggregate } from './orders.repository.js';
import type {
  AuditAction,
  Discount,
  Order,
  OrderReason,
  ReasonKind,
  SetDiscount,
  VoidInput,
} from '@fnb/contract';

/** Size of a discount in percent of what it applies to, for the group's limit (06 section 5). */
export function discountPercent(discount: Discount, base: number): number {
  if (discount.kind === 'percent') {
    return discount.percent;
  }
  return base > 0 ? (discount.amount * 100) / base : 100;
}

/**
 * Discounts, voids and reasons (POS-10, 11, 20 → 24). Each change is checked against the
 * permission and its limit (`PermissionGate`), recorded in the order history with who approved
 * it and why, and written to the audit log in the same transaction.
 */
@Injectable()
export class OrderAdjustmentsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly repository: OrdersRepository,
    private readonly gate: PermissionGate,
    private readonly audit: AuditService,
  ) {}

  /** POS-10: sets or removes the discount of one line of a draft. */
  async discountItem(
    context: CommandContext,
    orderId: string,
    itemId: string,
    input: SetDiscount,
  ): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      if (!canEditOrder(aggregate.order)) {
        await this.orders.refuseClosed(tx, context, aggregate.order, 'discount_item', {
          itemId,
          discount: input.discount,
        });
        return;
      }
      const item = aggregate.items.find((row) => row.id === itemId);
      if (!item) {
        throw notFound('order_item', itemId);
      }
      const gate = input.discount
        ? await this.gate.authorize(context, 'order.discount_item', {
            key: 'maxDiscountPercent',
            value: discountPercent(input.discount, item.gross),
          })
        : { approverUserId: null, reason: null };
      const lines = linesOf(aggregate).map((line) =>
        line.id === itemId ? { ...line, discount: input.discount } : line,
      );
      const reasons = new Map(aggregate.items.map((row) => [row.id, row.discountReason]));
      reasons.set(itemId, input.reason);
      await this.orders.reprice(tx, context, aggregate, {
        lines,
        discountReasons: reasons,
        ...(input.clientTotal === undefined ? {} : { clientTotal: input.clientTotal }),
      });
      await this.record(tx, context, aggregate, {
        type: 'discount_item',
        action: 'order.discount_item',
        reason: input.reason,
        gate,
        before: { itemId, discount: item.discount },
        after: { itemId, discount: input.discount, reasonId: input.reasonId },
      });
    });
    return this.orders.publish(context.branchId, orderId);
  }

  /** POS-11: sets or removes the discount of a whole draft. */
  async discountOrder(
    context: CommandContext,
    orderId: string,
    input: SetDiscount,
  ): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      if (!canEditOrder(aggregate.order)) {
        await this.orders.refuseClosed(tx, context, aggregate.order, 'discount_order', {
          discount: input.discount,
        });
        return;
      }
      const base = aggregate.order.subtotal - aggregate.order.promotionDiscount;
      const gate = input.discount
        ? await this.gate.authorize(context, 'order.discount_order', {
            key: 'maxDiscountPercent',
            value: discountPercent(input.discount, base),
          })
        : { approverUserId: null, reason: null };
      await this.orders.reprice(tx, context, aggregate, {
        orderDiscount: input.discount,
        orderDiscountReason: input.reason,
        ...(input.clientTotal === undefined ? {} : { clientTotal: input.clientTotal }),
      });
      await this.record(tx, context, aggregate, {
        type: 'discount_order',
        action: 'order.discount_order',
        reason: input.reason,
        gate,
        before: { discount: aggregate.order.orderDiscount },
        after: { discount: input.discount, reasonId: input.reasonId },
      });
    });
    return this.orders.publish(context.branchId, orderId);
  }

  /**
   * POS-21: voids a line already sent to the kitchen, on an order not paid yet. A pending line
   * is removed by editing the cart (POS-20); a served line, or a line of a paid order, is
   * refunded instead (POS-23).
   */
  async voidItem(
    context: CommandContext,
    orderId: string,
    itemId: string,
    input: VoidInput,
  ): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      const item = aggregate.items.find((row) => row.id === itemId);
      if (!item) {
        throw notFound('order_item', itemId);
      }
      const { order } = aggregate;
      const refusal =
        order.status === 'voided' || order.status === 'completed'
          ? 'ORDER_NOT_VOIDABLE'
          : order.paymentStatus !== 'unpaid'
            ? 'ORDER_PAID'
            : getItemVoidRequirement(item.status) !== 'needs_permission'
              ? 'ITEM_NOT_VOIDABLE'
              : null;
      if (refusal) {
        await this.orders.refuseClosed(tx, context, order, 'void_item', { itemId }, refusal);
        return;
      }
      const gate = await this.gate.authorize(context, 'order.void_item');
      const lines = linesOf(aggregate).map((line) =>
        line.id === itemId ? { ...line, status: 'voided' as const } : line,
      );
      await this.orders.reprice(tx, context, aggregate, { lines });
      await this.repository.updateItem(tx, itemId, {
        voidedAt: context.occurredAt,
        voidedBy: context.actorUserId,
        voidReason: input.reason,
      });
      await this.record(tx, context, aggregate, {
        type: 'void_item',
        action: 'order.void_item',
        reason: input.reason,
        gate,
        before: { itemId, status: item.status },
        after: { itemId, status: 'voided', reasonId: input.reasonId },
      });
    });
    return this.orders.publish(context.branchId, orderId);
  }

  /** POS-22: voids a whole order nothing has been paid on. A paid order is refunded instead. */
  async voidOrder(context: CommandContext, orderId: string, input: VoidInput): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      const result = transitionOrder(aggregate.order, 'void', aggregate.items);
      if (!result.ok) {
        const code = result.code === 'order_paid' ? 'ORDER_PAID' : 'ORDER_NOT_VOIDABLE';
        await this.orders.refuseClosed(tx, context, aggregate.order, 'voided', {}, code);
        return;
      }
      const gate = await this.gate.authorize(context, 'order.void_order');
      await this.close(tx, context, aggregate, input.reason);
      await this.record(tx, context, aggregate, {
        type: 'voided',
        action: 'order.void',
        reason: input.reason,
        gate,
        before: { status: aggregate.order.status },
        after: { status: 'voided', reasonId: input.reasonId },
      });
    });
    return this.orders.publish(context.branchId, orderId);
  }

  /**
   * Throws away a draft nothing was paid on (12: "huỷ đơn nháp không cần quyền"): the cashier
   * abandons a cart. Needs only `order.create`; the order stays, as voided, for the history.
   */
  async discard(context: CommandContext, orderId: string): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      if (!canEditOrder(aggregate.order)) {
        await this.orders.refuseClosed(tx, context, aggregate.order, 'discarded', {});
        return;
      }
      await this.close(tx, context, aggregate, null);
      await this.orders.recordEvent(tx, context, orderId, { type: 'discarded' });
    });
    return this.orders.publish(context.branchId, orderId);
  }

  /** Reasons offered at the branch (POS-24). */
  async reasons(branchId: string, kind?: ReasonKind): Promise<OrderReason[]> {
    return (await this.repository.reasons(branchId, kind)).map((row) => ({
      id: row.id,
      branchId: row.branchId,
      kind: row.kind,
      name: row.name,
      sortOrder: row.sortOrder,
      returnsToStock: row.returnsToStock,
    }));
  }

  private async close(
    tx: Executor,
    context: CommandContext,
    aggregate: OrderAggregate,
    reason: string | null,
  ): Promise<void> {
    await this.repository.updateOrder(tx, aggregate.order.id, {
      status: 'voided',
      voidedAt: context.occurredAt,
      voidedBy: context.actorUserId,
      voidReason: reason,
      ...this.orders.mergeFlags(context, aggregate.order),
    });
    for (const item of aggregate.items) {
      if (item.status !== 'voided' && item.status !== 'served') {
        await this.repository.updateItem(tx, item.id, { status: 'voided' });
      }
    }
  }

  private async record(
    tx: Executor,
    context: CommandContext,
    aggregate: OrderAggregate,
    change: {
      type: 'discount_item' | 'discount_order' | 'void_item' | 'voided';
      action: AuditAction;
      reason: string | null;
      gate: GateResult;
      before: Record<string, unknown>;
      after: Record<string, unknown>;
    },
  ): Promise<void> {
    const orderId = aggregate.order.id;
    await this.orders.recordEvent(tx, context, orderId, {
      type: change.type,
      reason: change.reason,
      approverUserId: change.gate.approverUserId,
      data: change.after,
    });
    await this.audit.record(
      {
        action: change.action,
        actorUserId: context.actorUserId,
        branchId: context.branchId,
        deviceId: context.deviceId,
        entityType: 'order',
        entityId: orderId,
        before: change.before,
        after: change.after,
        metadata: {
          reason: change.reason,
          invoiceNumber: aggregate.order.invoiceNumber,
          isOffline: context.mode === 'offline',
          ...(change.gate.approverUserId
            ? {
                approval: {
                  approverUserId: change.gate.approverUserId,
                  reason: change.gate.reason,
                },
              }
            : {}),
        },
      },
      tx,
    );
  }
}
