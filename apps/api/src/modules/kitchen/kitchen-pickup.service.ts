import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, ne } from 'drizzle-orm';

import { getBusinessDate } from '@fnb/utils';

import { DB } from '../../db/database.js';
import { BranchesService } from '../branches/branches.service.js';
import { OrderServingService } from '../orders/order-serving.service.js';
import { orderItems, orders } from '../orders/schema.js';
import { kitchenStations, kitchenTicketItems, kitchenTickets } from './schema.js';

import type { Database } from '../../db/database.js';
import type { KitchenPriority, PickupBoard, PickupOrder } from '@fnb/contract';

/** Orders paid longer ago than this are not shown at the counter any more. */
const PICKUP_WINDOW_HOURS = 18;

const PRIORITY_RANK: Record<KitchenPriority, number> = { normal: 0, later: 1, rush: 2 };

/**
 * The counter's view (KDS-24, M4-09; mockup `pos-orders`): orders paid and still in the kitchen,
 * with their progress on the stations that use the kitchen screen, ready ones first.
 */
@Injectable()
export class KitchenPickupService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly branches: BranchesService,
    private readonly serving: OrderServingService,
  ) {}

  async board(branchId: string, now: Date = new Date()): Promise<PickupBoard> {
    const settings = await this.branches.getSettings(branchId, now);
    const since = new Date(now.getTime() - PICKUP_WINDOW_HOURS * 3_600_000);
    const orderRows = await this.db
      .select()
      .from(orders)
      .where(
        and(eq(orders.branchId, branchId), eq(orders.status, 'sent'), gte(orders.paidAt, since)),
      );
    const orderIds = orderRows.map((row) => row.id);
    const [ticketRows, itemRows, lines] =
      orderIds.length === 0
        ? [[], [], []]
        : await Promise.all([
            this.db
              .select({ ticket: kitchenTickets, station: kitchenStations })
              .from(kitchenTickets)
              .innerJoin(kitchenStations, eq(kitchenStations.id, kitchenTickets.stationId))
              .where(
                and(
                  inArray(kitchenTickets.orderId, orderIds),
                  eq(kitchenTickets.kind, 'order'),
                  ne(kitchenTickets.status, 'cancelled'),
                ),
              ),
            this.db
              .select()
              .from(kitchenTicketItems)
              .innerJoin(kitchenTickets, eq(kitchenTickets.id, kitchenTicketItems.ticketId))
              .where(
                and(
                  inArray(kitchenTickets.orderId, orderIds),
                  eq(kitchenTickets.kind, 'order'),
                  ne(kitchenTicketItems.status, 'cancelled'),
                ),
              ),
            this.db
              .select()
              .from(orderItems)
              .where(and(inArray(orderItems.orderId, orderIds), ne(orderItems.status, 'voided'))),
          ]);
    const result: PickupOrder[] = orderRows.map((order) => {
      const tickets = ticketRows.filter((row) => row.ticket.orderId === order.id);
      const tracked = tickets.filter((row) => row.station.receiveMode !== 'printer');
      const trackedIds = new Set(tracked.map((row) => row.ticket.id));
      const trackedItems = itemRows.filter((row) => trackedIds.has(row.kitchen_tickets.id));
      const isReady = tracked.length > 0 && tracked.every((row) => row.ticket.status === 'done');
      const isStarted = trackedItems.some((row) => row.kitchen_ticket_items.status !== 'waiting');
      const doneTimes = tracked.flatMap((row) => (row.ticket.doneAt ? [row.ticket.doneAt] : []));
      const overdueMinutes = Math.min(
        ...(tracked.length > 0 ? tracked : tickets).map((row) => row.station.overdueMinutes),
      );
      const sentAt = order.paidAt ?? order.occurredAt;
      const priority = tickets.reduce<KitchenPriority>(
        (best, row) =>
          PRIORITY_RANK[row.ticket.priority] > PRIORITY_RANK[best] ? row.ticket.priority : best,
        'normal',
      );
      return {
        orderId: order.id,
        queueNumber: order.queueNumber,
        queuePrefix: order.queuePrefix,
        orderType: order.orderType,
        priority,
        state: isReady ? 'ready' : isStarted ? 'preparing' : 'waiting',
        sentAt: sentAt.toISOString(),
        readyAt: isReady
          ? new Date(Math.max(...doneTimes.map((time) => time.getTime()))).toISOString()
          : null,
        overdueAt: Number.isFinite(overdueMinutes)
          ? new Date(sentAt.getTime() + overdueMinutes * 60_000).toISOString()
          : null,
        itemsDone: trackedItems.filter((row) => row.kitchen_ticket_items.status === 'done').length,
        itemsTotal: trackedItems.length,
        items: lines
          .filter((line) => line.orderId === order.id)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((line) => ({ name: line.name, quantity: line.quantity - line.refundedQuantity }))
          .filter((line) => line.quantity > 0),
      };
    });
    const ready = result
      .filter((order) => order.state === 'ready')
      .sort((a, b) => (a.readyAt ?? '').localeCompare(b.readyAt ?? ''));
    const cooking = result
      .filter((order) => order.state !== 'ready')
      .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    const businessDate = getBusinessDate(now, settings.timezone, settings.dayCutoffTime);
    return {
      orders: [...ready, ...cooking],
      handedOverToday: await this.serving.countHandedOver(branchId, businessDate),
    };
  }
}
