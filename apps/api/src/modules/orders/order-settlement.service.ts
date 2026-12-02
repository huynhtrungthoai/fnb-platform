import { Injectable } from '@nestjs/common';

import { derivePaymentStatus, transitionOrder } from '@fnb/pos-core';

import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Executor } from '../../db/database.js';
import type { OrderAggregate } from './orders.repository.js';
import type { PaymentMethod } from '@fnb/contract';

/** A payment as the order sees it. */
export interface PaymentApplied {
  paymentId: string;
  method: PaymentMethod;
  amount: number;
  tipAmount: number;
  cashSessionId: string | null;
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
    await this.repository.updateOrder(tx, order.id, {
      paidAmount,
      tipAmount: order.tipAmount + payment.tipAmount,
      ...(isVoided ? {} : { paymentStatus }),
      cashSessionId: order.cashSessionId ?? payment.cashSessionId,
      ...(paymentStatus === 'paid' && order.paidAt === null ? { paidAt: context.occurredAt } : {}),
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
      },
    });
    if (sent?.ok) {
      for (const item of aggregate.items) {
        if (item.status === 'pending') {
          await this.repository.updateItem(tx, item.id, { status: 'sent' });
        }
      }
      await this.orders.recordEvent(tx, context, order.id, { type: 'sent_to_kitchen' });
    }
  }
}
