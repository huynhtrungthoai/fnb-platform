import { Injectable } from '@nestjs/common';

import { derivePaymentStatus, transitionOrder } from '@fnb/pos-core';

import { OrderKitchenRelay } from './order-kitchen-relay.js';
import { OrderStockRelay } from './order-stock-relay.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Executor } from '../../db/database.js';
import type { OrderAggregate } from './orders.repository.js';
import type { DeviceKitchenTicket, PaymentMethod } from '@fnb/contract';

/** A payment as the order sees it. */
export interface PaymentApplied {
  paymentId: string;
  method: PaymentMethod;
  amount: number;
  tipAmount: number;
  /** Cash rounding of the payment (POS-15); kept apart from the total. */
  roundingAmount: number;
  cashSessionId: string | null;
  /** Business day of the payment at the branch; the order's revenue day once paid (M7-01). */
  businessDate: string;
  /** Call number the device gave offline (POS-09); null: the server gives one. */
  deviceQueueNumber?: number | null;
  /** Kitchen tickets the paying POS printed (D-63); null: the server splits the order. */
  kitchenTickets?: readonly DeviceKitchenTicket[] | null;
}

/** A refund as the order sees it. */
export interface RefundApplied {
  refundId: string;
  amount: number;
  items: readonly { itemId: string; quantity: number; amount: number }[];
  reason: string;
  approverUserId: string | null;
  data: Record<string, unknown>;
}

/**
 * Money arriving on and leaving an order (12 "Vòng đời đơn", D-23, D-26). The `payments` module
 * owns payments and refunds and calls this service to move the order's amounts and states, so
 * only `orders` writes the order tables.
 */
@Injectable()
export class OrderSettlementService {
  constructor(
    private readonly orders: OrdersService,
    private readonly repository: OrdersRepository,
    private readonly kitchen: OrderKitchenRelay,
    private readonly stock: OrderStockRelay,
  ) {}

  /**
   * Adds a payment to the order. Once paid in full, a draft goes to the kitchen (D-26): the order
   * becomes `sent` and its pending lines `sent`. A voided order keeps its state (an offline
   * payment on it is only recorded and flagged by the caller).
   */
  async applyPayment(
    tx: Executor,
    context: CommandContext,
    aggregate: OrderAggregate,
    payment: PaymentApplied,
  ): Promise<void> {
    const { order } = aggregate;
    const paidAmount = order.paidAmount + payment.amount;
    const paymentStatus = derivePaymentStatus({
      total: order.total,
      paid: paidAmount,
      refunded: order.refundedAmount,
    });
    const isVoided = order.status === 'voided';
    const sent =
      !isVoided && paymentStatus === 'paid'
        ? transitionOrder(
            { status: order.status, paymentStatus },
            'send_to_kitchen',
            aggregate.items,
          )
        : null;
    const given =
      sent?.ok && order.queueNumber === null
        ? await this.queueNumber(tx, context, order, payment)
        : null;
    const queue = given ?? {};
    await this.repository.updateOrder(tx, order.id, {
      ...queue,
      paidAmount,
      tipAmount: order.tipAmount + payment.tipAmount,
      roundingAmount: order.roundingAmount + payment.roundingAmount,
      ...(isVoided ? {} : { paymentStatus }),
      cashSessionId: order.cashSessionId ?? payment.cashSessionId,
      ...(paymentStatus === 'paid' && order.paidAt === null
        ? { paidAt: context.occurredAt, paidBusinessDate: payment.businessDate }
        : {}),
      ...(sent?.ok ? { status: sent.state.status } : {}),
      ...this.orders.mergeFlags(context, order),
    });
    await this.orders.recordEvent(tx, context, order.id, {
      type: 'payment',
      data: {
        paymentId: payment.paymentId,
        method: payment.method,
        amount: payment.amount,
        tipAmount: payment.tipAmount,
        roundingAmount: payment.roundingAmount,
      },
    });
    if (!isVoided && paymentStatus === 'paid' && order.paidAt === null) {
      // INV-30: stock is deducted once the order is paid in full, by a job queued after commit.
      await this.stock.paid(tx, context, order.id);
    }
    if (sent?.ok) {
      const itemIds: string[] = [];
      for (const item of aggregate.items) {
        if (item.status === 'pending') {
          await this.repository.updateItem(tx, item.id, { status: 'sent' });
          itemIds.push(item.id);
        }
      }
      await this.orders.recordEvent(tx, context, order.id, { type: 'sent_to_kitchen' });
      // KDS-10: split into kitchen tickets per station in the same transaction (M4-08).
      await this.kitchen.sent(tx, context, {
        aggregate,
        itemIds,
        queueNumber: given?.queueNumber ?? order.queueNumber,
        queuePrefix: given ? given.queuePrefix : order.queuePrefix,
        deviceTickets: payment.kitchenTickets ?? null,
      });
    }
  }

  /**
   * Gives money back on the order (POS-23, PAY-22). Lines record how many of them and how much
   * went back; a line given back in full that was not served yet is voided, so the kitchen stops
   * on it. The order's money is kept as sold; `payment_status` follows the amounts (12).
   */
  async applyRefund(
    tx: Executor,
    context: CommandContext,
    aggregate: OrderAggregate,
    refund: RefundApplied,
  ): Promise<void> {
    const { order } = aggregate;
    // An offline refund above what was paid is recorded in full by the caller and flagged; the
    // order never shows more refunded than paid.
    const refundedAmount = Math.min(order.refundedAmount + refund.amount, order.paidAmount);
    const paymentStatus = derivePaymentStatus({
      total: order.total,
      paid: order.paidAmount,
      refunded: refundedAmount,
    });
    await this.repository.updateOrder(tx, order.id, {
      refundedAmount,
      ...(order.status === 'voided' ? {} : { paymentStatus }),
      ...this.orders.mergeFlags(context, order),
    });
    for (const line of refund.items) {
      const item = aggregate.items.find((row) => row.id === line.itemId);
      if (!item) {
        continue;
      }
      const refundedQuantity = Math.min(item.refundedQuantity + line.quantity, item.quantity);
      const isGone =
        refundedQuantity === item.quantity && item.status !== 'served' && item.status !== 'voided';
      await this.repository.updateItem(tx, item.id, {
        refundedQuantity,
        refundedAmount: item.refundedAmount + line.amount,
        ...(isGone ? { status: 'voided' as const } : {}),
      });
    }
    // KDS-13: lines the kitchen has not finished get a void ticket.
    await this.kitchen.takenBack(tx, context, {
      orderId: order.id,
      lines: refund.items.map((line) => ({ itemId: line.itemId, quantity: line.quantity })),
    });
    await this.orders.recordEvent(tx, context, order.id, {
      type: 'refund',
      reason: refund.reason,
      approverUserId: refund.approverUserId,
      data: { refundId: refund.refundId, amount: refund.amount, ...refund.data },
    });
    // D-68: the refund reason may give back to stock what the kitchen had not made.
    await this.stock.refunded(tx, context, refund.refundId);
  }

  /**
   * POS-09: the call number is given when the order is paid, counting from 1 each business day
   * of the branch. A number the device gave offline keeps the device prefix (the part of its code
   * after the branch, `P01`) so it never collides with the server's.
   */
  private async queueNumber(
    tx: Executor,
    context: CommandContext,
    order: OrderAggregate['order'],
    payment: PaymentApplied,
  ): Promise<{ queueNumber: number; queuePrefix: string | null }> {
    const fromDevice = payment.deviceQueueNumber ?? null;
    if (context.mode === 'offline' && fromDevice !== null && context.deviceId) {
      const code = (await this.repository.deviceCode(context.deviceId, tx)) ?? '';
      return { queueNumber: fromDevice, queuePrefix: code.split('-').pop() ?? code };
    }
    return {
      queueNumber: await this.repository.nextQueueNumber(tx, order.branchId, order.businessDate),
      queuePrefix: null,
    };
  }
}
