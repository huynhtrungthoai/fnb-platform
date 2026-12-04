import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, notInArray } from 'drizzle-orm';

import { reconcileOrderStatus } from '@fnb/pos-core';

import { AppError } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { OrderKitchenRelay } from './order-kitchen-relay.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';
import { orderItems, orders } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { Order, OrderItemStatus } from '@fnb/contract';

/** What the kitchen reports of a line (KDS-21): sent, being made, ready. */
export type KitchenLineStatus = Extract<OrderItemStatus, 'sent' | 'preparing' | 'ready'>;

/**
 * Serving an order (KDS-21, 24; M4-09): the kitchen moves the lines through `sent → preparing →
 * ready`, and the counter hands the order to the customer, which serves every line and closes
 * the paid order (`sent → served → completed`). Only `orders` writes the order tables.
 */
@Injectable()
export class OrderServingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly repository: OrdersRepository,
    private readonly kitchen: OrderKitchenRelay,
  ) {}

  /** Lines follow their kitchen ticket; lines voided or already handed out stay as they are. */
  async setKitchenProgress(
    tx: Executor,
    itemIds: readonly string[],
    status: KitchenLineStatus,
  ): Promise<void> {
    if (itemIds.length === 0) {
      return;
    }
    await tx
      .update(orderItems)
      .set({ status })
      .where(
        and(
          inArray(orderItems.id, [...itemIds]),
          notInArray(orderItems.status, ['voided', 'served', 'pending']),
        ),
      );
  }

  /** True while the order waits in the kitchen (`sent`), not handed out or voided. */
  async isInKitchen(tx: Executor, orderId: string): Promise<boolean> {
    const [row] = await tx
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId));
    return row?.status === 'sent';
  }

  /** KDS-24: the kitchen finished every tracked ticket of the order; kept in its history. */
  async recordReady(tx: Executor, context: CommandContext, orderId: string): Promise<void> {
    await this.orders.recordEvent(tx, context, orderId, { type: 'ready' });
  }

  /**
   * The counter called the number and handed the order out: every line still in the kitchen is
   * served, the order becomes `served` and, paid in full, `completed`; tickets still open close.
   */
  async handOver(context: CommandContext, orderId: string): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      const { order } = aggregate;
      if (order.status !== 'sent') {
        throw new AppError('ORDER_NOT_IN_KITCHEN', `Order ${orderId} is not in the kitchen`);
      }
      const items = aggregate.items.map((item) =>
        item.status === 'voided' || item.status === 'pending'
          ? item
          : { ...item, status: 'served' as const },
      );
      for (const item of items) {
        if (item.status === 'served') {
          await this.repository.updateItem(tx, item.id, { status: 'served' });
        }
      }
      const next = reconcileOrderStatus(
        { status: order.status, paymentStatus: order.paymentStatus },
        items,
      );
      await this.repository.updateOrder(tx, orderId, { status: next.status });
      await this.orders.recordEvent(tx, context, orderId, { type: 'handed_over' });
      await this.kitchen.handedOver(tx, context, orderId);
    });
    return this.orders.publish(context.branchId, orderId, context);
  }

  /** Orders of the branch handed out on a business day (the counter's footer). */
  async countHandedOver(branchId: string, businessDate: string): Promise<number> {
    return this.repository.countServed(branchId, businessDate);
  }
}
