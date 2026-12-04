import { Injectable } from '@nestjs/common';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Executor } from '../../db/database.js';
import type { OrderAggregate } from './orders.repository.js';
import type { DeviceKitchenTicket } from '@fnb/contract';

/** An order that has just gone to the kitchen (D-26), inside the paying transaction. */
export interface OrderSentToKitchen {
  aggregate: OrderAggregate;
  /** Lines that went to the kitchen now. */
  itemIds: readonly string[];
  queueNumber: number | null;
  queuePrefix: string | null;
  /** How the paying POS split and printed it (D-63); null: split on the server. */
  deviceTickets: readonly DeviceKitchenTicket[] | null;
}

/** Lines of an order taken back by a refund (KDS-13). */
export interface OrderLinesTakenBack {
  orderId: string;
  lines: readonly { itemId: string; quantity: number }[];
}

/** What the kitchen does when an order moves; registered by the kitchen module. */
export interface OrderKitchenHooks {
  sent(tx: Executor, context: CommandContext, order: OrderSentToKitchen): Promise<void>;
  takenBack(tx: Executor, context: CommandContext, change: OrderLinesTakenBack): Promise<void>;
  /** The order was handed out: its open tickets close (M4-09). */
  handedOver(tx: Executor, context: CommandContext, orderId: string): Promise<void>;
}

/**
 * Lets the `kitchen` module act inside the order's transaction without `orders` depending on it
 * (the kitchen reads orders and moves their lines, so the dependency goes the other way). Each
 * module still writes only its own tables.
 */
@Injectable()
export class OrderKitchenRelay {
  private hooks: OrderKitchenHooks | null = null;

  /** Called once by the kitchen module at start. */
  register(hooks: OrderKitchenHooks): void {
    this.hooks = hooks;
  }

  async sent(tx: Executor, context: CommandContext, order: OrderSentToKitchen): Promise<void> {
    await this.hooks?.sent(tx, context, order);
  }

  async handedOver(tx: Executor, context: CommandContext, orderId: string): Promise<void> {
    await this.hooks?.handedOver(tx, context, orderId);
  }

  async takenBack(
    tx: Executor,
    context: CommandContext,
    change: OrderLinesTakenBack,
  ): Promise<void> {
    if (change.lines.length > 0) {
      await this.hooks?.takenBack(tx, context, change);
    }
  }
}
