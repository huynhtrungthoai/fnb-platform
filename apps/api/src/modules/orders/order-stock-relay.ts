import { Injectable } from '@nestjs/common';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Executor } from '../../db/database.js';

/** What the stock does when an order is paid in full or refunded; registered by inventory. */
export interface OrderStockHooks {
  /** INV-30: the order was paid in full for the first time, inside the paying transaction. */
  paid(tx: Executor, context: CommandContext, orderId: string): Promise<void>;
  /** D-68: a refund of the order was recorded, inside its transaction. */
  refunded(tx: Executor, context: CommandContext, refundId: string): Promise<void>;
}

/**
 * Lets the `inventory` module learn that an order was paid without `orders` (or `payments`)
 * depending on it, like `OrderKitchenRelay` (M4-08). The inventory module only queues its
 * deduction job once the paying transaction is committed; it never writes order tables.
 */
@Injectable()
export class OrderStockRelay {
  private hooks: OrderStockHooks | null = null;

  /** Called once by the inventory module at start. */
  register(hooks: OrderStockHooks): void {
    this.hooks = hooks;
  }

  async paid(tx: Executor, context: CommandContext, orderId: string): Promise<void> {
    await this.hooks?.paid(tx, context, orderId);
  }

  async refunded(tx: Executor, context: CommandContext, refundId: string): Promise<void> {
    await this.hooks?.refunded(tx, context, refundId);
  }
}
