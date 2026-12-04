import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, ne } from 'drizzle-orm';

import { createKitchenRouter, splitByStation } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { afterCommit, flushAfterCommit } from '../../common/commands/command-context.js';
import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { categories, products } from '../catalog/schema.js';
import { OrderServingService } from '../orders/order-serving.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { KitchenStationsService } from './kitchen-stations.service.js';
import { kitchenStations, kitchenTicketItems, kitchenTickets } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { OrderLinesTakenBack, OrderSentToKitchen } from '../orders/order-kitchen-relay.js';
import type { OrderAggregate } from '../orders/orders.repository.js';
import type {
  DeviceKitchenTicket,
  KitchenPriority,
  KitchenTicket,
  KitchenTicketListQuery,
  KitchenTicketStatus,
  SetTicketItemStatus,
} from '@fnb/contract';

type TicketRow = typeof kitchenTickets.$inferSelect;
type TicketItemRow = typeof kitchenTicketItems.$inferSelect;
type OrderLine = OrderAggregate['items'][number];

/** Order line state that mirrors a ticket line state (KDS-21). */
const LINE_STATUS = { waiting: 'sent', preparing: 'preparing', done: 'ready' } as const;

/** Open tickets: what the kitchen still works on. */
const OPEN: KitchenTicketStatus[] = ['waiting', 'preparing'];

/** Most tickets one board request returns. */
const LIST_LIMIT = 300;

/** A ticket with its lines, as the API returns it. */
export function toTicket(row: TicketRow, items: readonly TicketItemRow[]): KitchenTicket {
  return {
    id: row.id,
    branchId: row.branchId,
    orderId: row.orderId,
    stationId: row.stationId,
    kind: row.kind,
    voidsTicketId: row.voidsTicketId,
    status: row.status,
    priority: row.priority,
    queueNumber: row.queueNumber,
    queuePrefix: row.queuePrefix,
    orderType: row.orderType,
    businessDate: row.businessDate,
    sentAt: row.sentAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    doneAt: row.doneAt?.toISOString() ?? null,
    items: items
      .filter((item) => item.ticketId === row.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        id: item.id,
        orderItemId: item.orderItemId,
        productId: item.productId,
        name: item.name,
        variantName: item.variantName,
        modifiers: item.modifiers,
        note: item.note,
        quantity: item.quantity,
        cancelledQuantity: item.cancelledQuantity,
        status: item.status,
      })),
  };
}

/**
 * State of a ticket from its lines: cancelled when every line is, done when every line still
 * to make is done, preparing once a line started, otherwise waiting (KDS-21).
 */
export function ticketStatusOf(
  items: readonly { status: KitchenTicketStatus }[],
): KitchenTicketStatus {
  const live = items.filter((item) => item.status !== 'cancelled');
  if (live.length === 0) {
    return 'cancelled';
  }
  if (live.every((item) => item.status === 'done')) {
    return 'done';
  }
  return live.some((item) => item.status !== 'waiting') ? 'preparing' : 'waiting';
}

/**
 * Kitchen tickets (KDS-10 → 14, M4-08). A paid order is split per station in the paying
 * transaction, keeping the split the paying POS printed when it is usable (D-63); a refund of
 * lines the kitchen has not finished cancels them and makes a void ticket.
 */
@Injectable()
export class KitchenTicketsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly stations: KitchenStationsService,
    private readonly realtime: RealtimeGateway,
    private readonly serving: OrderServingService,
    private readonly audit: AuditService,
  ) {}

  /** KDS-10: one ticket per station for the lines that just went to the kitchen. */
  async dispatch(tx: Executor, context: CommandContext, input: OrderSentToKitchen): Promise<void> {
    const { order } = input.aggregate;
    const sentIds = new Set(input.itemIds);
    const lines = input.aggregate.items.filter((item) => sentIds.has(item.id));
    if (lines.length === 0) {
      return;
    }
    const existing = await tx
      .select({ id: kitchenTickets.id })
      .from(kitchenTickets)
      .where(and(eq(kitchenTickets.orderId, order.id), eq(kitchenTickets.kind, 'order')));
    if (existing.length > 0) {
      return;
    }
    const routing = await this.stations.routing(order.branchId, tx);
    const groups =
      this.deviceSplit(input.deviceTickets, lines, routing.stations) ??
      (await this.serverSplit(tx, lines, routing)).map((group) => ({ id: uuidv7(), ...group }));
    for (const group of groups) {
      await tx.insert(kitchenTickets).values({
        id: group.id,
        branchId: order.branchId,
        orderId: order.id,
        stationId: group.stationId,
        kind: 'order',
        status: 'waiting',
        queueNumber: input.queueNumber,
        queuePrefix: input.queuePrefix,
        orderType: order.orderType,
        businessDate: order.businessDate,
        sentAt: context.occurredAt,
        deviceId: context.deviceId,
        createdBy: context.actorUserId,
      });
      await tx.insert(kitchenTicketItems).values(
        group.lines.map((line, index) => ({
          branchId: order.branchId,
          ticketId: group.id,
          orderItemId: line.id,
          productId: line.productId,
          name: line.name,
          variantName: line.variantName,
          modifiers: line.modifiers.map((modifier) => ({
            name: modifier.name,
            quantity: modifier.quantity,
          })),
          note: line.note,
          quantity: line.quantity,
          status: 'waiting' as const,
          sortOrder: index,
        })),
      );
      afterCommit(context, () => {
        this.realtime.emitToBranch(order.branchId, 'ticket.created', {
          ticketId: group.id,
          stationId: group.stationId,
          orderId: order.id,
          kind: 'order',
        });
      });
    }
  }

  /**
   * KDS-13: lines taken back before the kitchen finished them are cancelled on their ticket, and
   * the station gets a void ticket listing what to stop making. Finished lines stay as they are.
   */
  async takeBack(
    tx: Executor,
    context: CommandContext,
    change: OrderLinesTakenBack,
  ): Promise<void> {
    const itemIds = change.lines.map((line) => line.itemId);
    const rows = await tx
      .select({ item: kitchenTicketItems, ticket: kitchenTickets })
      .from(kitchenTicketItems)
      .innerJoin(kitchenTickets, eq(kitchenTickets.id, kitchenTicketItems.ticketId))
      .where(
        and(
          inArray(kitchenTicketItems.orderItemId, itemIds),
          eq(kitchenTickets.kind, 'order'),
          inArray(kitchenTicketItems.status, OPEN),
        ),
      )
      .for('update');
    const voids = new Map<
      string,
      { ticket: TicketRow; items: { row: TicketItemRow; quantity: number }[] }
    >();
    for (const line of change.lines) {
      let left = line.quantity;
      for (const row of rows.filter((entry) => entry.item.orderItemId === line.itemId)) {
        const open = row.item.quantity - row.item.cancelledQuantity;
        const quantity = Math.min(open, left);
        if (quantity <= 0) {
          continue;
        }
        left -= quantity;
        const cancelledQuantity = row.item.cancelledQuantity + quantity;
        await tx
          .update(kitchenTicketItems)
          .set({
            cancelledQuantity,
            ...(cancelledQuantity === row.item.quantity ? { status: 'cancelled' as const } : {}),
          })
          .where(eq(kitchenTicketItems.id, row.item.id));
        const entry = voids.get(row.ticket.id) ?? { ticket: row.ticket, items: [] };
        entry.items.push({ row: row.item, quantity });
        voids.set(row.ticket.id, entry);
      }
    }
    for (const { ticket, items } of voids.values()) {
      await this.refreshStatus(tx, ticket.id);
      const voidId = uuidv7();
      await tx.insert(kitchenTickets).values({
        id: voidId,
        branchId: ticket.branchId,
        orderId: ticket.orderId,
        stationId: ticket.stationId,
        kind: 'void',
        voidsTicketId: ticket.id,
        status: 'done',
        priority: ticket.priority,
        queueNumber: ticket.queueNumber,
        queuePrefix: ticket.queuePrefix,
        orderType: ticket.orderType,
        businessDate: ticket.businessDate,
        sentAt: context.occurredAt,
        doneAt: context.occurredAt,
        deviceId: context.deviceId,
        createdBy: context.actorUserId,
      });
      await tx.insert(kitchenTicketItems).values(
        items.map(({ row, quantity }, index) => ({
          branchId: ticket.branchId,
          ticketId: voidId,
          orderItemId: row.orderItemId,
          productId: row.productId,
          name: row.name,
          variantName: row.variantName,
          modifiers: row.modifiers,
          note: row.note,
          quantity,
          cancelledQuantity: quantity,
          status: 'cancelled' as const,
          sortOrder: index,
        })),
      );
      afterCommit(context, () => {
        const ids = { stationId: ticket.stationId, orderId: ticket.orderId };
        this.realtime.emitToBranch(ticket.branchId, 'ticket.updated', {
          ticketId: ticket.id,
          ...ids,
        });
        this.realtime.emitToBranch(ticket.branchId, 'ticket.created', {
          ticketId: voidId,
          kind: 'void',
          ...ids,
        });
      });
    }
  }

  /** Tickets of a branch for the kitchen screen, Admin and the counter, oldest first. */
  async list(branchId: string, query: KitchenTicketListQuery): Promise<KitchenTicket[]> {
    const conditions = [eq(kitchenTickets.branchId, branchId)];
    if (query.stationId) {
      conditions.push(eq(kitchenTickets.stationId, query.stationId));
    }
    if (query.orderId) {
      conditions.push(eq(kitchenTickets.orderId, query.orderId));
    }
    if (query.state === 'open') {
      conditions.push(inArray(kitchenTickets.status, OPEN), eq(kitchenTickets.kind, 'order'));
    } else if (query.state === 'done') {
      conditions.push(eq(kitchenTickets.status, 'done'), ne(kitchenTickets.kind, 'void'));
      if (query.since) {
        conditions.push(gte(kitchenTickets.doneAt, new Date(query.since)));
      }
    }
    const rows = await this.db
      .select()
      .from(kitchenTickets)
      .where(and(...conditions))
      .orderBy(
        ...(query.state === 'done'
          ? [desc(kitchenTickets.doneAt)]
          : [asc(kitchenTickets.sentAt), asc(kitchenTickets.createdAt)]),
      )
      .limit(LIST_LIMIT);
    return this.withItems(rows);
  }

  /** KDS-12: rush an order or hold it ("ra món sau") on every open ticket of it. */
  async setPriority(
    branchId: string,
    orderId: string,
    priority: KitchenPriority,
  ): Promise<KitchenTicket[]> {
    const rows = await this.db
      .update(kitchenTickets)
      .set({ priority, updatedAt: new Date() })
      .where(
        and(
          eq(kitchenTickets.branchId, branchId),
          eq(kitchenTickets.orderId, orderId),
          eq(kitchenTickets.kind, 'order'),
          inArray(kitchenTickets.status, OPEN),
        ),
      )
      .returning();
    if (rows.length === 0) {
      throw notFound('order', orderId);
    }
    for (const row of rows) {
      this.realtime.emitToBranch(branchId, 'ticket.updated', {
        ticketId: row.id,
        stationId: row.stationId,
        orderId,
      });
    }
    return this.withItems(rows);
  }

  /** KDS-21: the kitchen starts a whole ticket; its waiting lines become "preparing". */
  async start(context: CommandContext, ticketId: string): Promise<KitchenTicket> {
    return this.move(context, ticketId, (item) =>
      item.status === 'waiting' ? 'preparing' : item.status,
    );
  }

  /** KDS-21: the whole ticket is done; every line still to make is done. */
  async finish(context: CommandContext, ticketId: string): Promise<KitchenTicket> {
    return this.move(context, ticketId, (item) =>
      item.status === 'cancelled' ? 'cancelled' : 'done',
    );
  }

  /** KDS-21: one line moves (tapped on the ticket); the ticket follows its lines. */
  async setItem(
    context: CommandContext,
    ticketId: string,
    itemId: string,
    input: SetTicketItemStatus,
  ): Promise<KitchenTicket> {
    return this.move(
      context,
      ticketId,
      (item) => (item.id === itemId && item.status !== 'cancelled' ? input.status : item.status),
      itemId,
    );
  }

  /**
   * Applies new line states to an open ticket of the branch, keeps the order lines in step, and
   * tells the counter when the whole order is ready (KDS-24).
   */
  private async move(
    context: CommandContext,
    ticketId: string,
    next: (item: TicketItemRow) => KitchenTicketStatus,
    itemId?: string,
  ): Promise<KitchenTicket> {
    const ticket = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.id, ticketId))
        .for('update');
      if (row?.branchId !== context.branchId) {
        throw notFound('kitchen_ticket', ticketId);
      }
      if (row.kind !== 'order' || !OPEN.includes(row.status)) {
        throw new AppError('TICKET_NOT_OPEN', `Ticket ${ticketId} is not open`);
      }
      const items = await tx
        .select()
        .from(kitchenTicketItems)
        .where(eq(kitchenTicketItems.ticketId, ticketId));
      if (itemId && !items.some((item) => item.id === itemId && item.status !== 'cancelled')) {
        throw notFound('kitchen_ticket_item', itemId);
      }
      const changed = items.flatMap((item) => {
        const status = next(item);
        return status === item.status ? [] : [{ item, status }];
      });
      for (const { item, status } of changed) {
        await tx
          .update(kitchenTicketItems)
          .set({ status })
          .where(eq(kitchenTicketItems.id, item.id));
        if (status !== 'cancelled') {
          await this.serving.setKitchenProgress(tx, [item.orderItemId], LINE_STATUS[status]);
        }
      }
      const statuses = items.map(
        (item) => changed.find((entry) => entry.item.id === item.id)?.status ?? item.status,
      );
      const status = ticketStatusOf(statuses.map((value) => ({ status: value })));
      const now = context.occurredAt;
      const [updated] = await tx
        .update(kitchenTickets)
        .set({
          status,
          startedAt: row.startedAt ?? (status === 'waiting' ? null : now),
          doneAt: status === 'done' ? now : null,
          doneBy: status === 'done' ? context.actorUserId : null,
          updatedAt: now,
        })
        .where(eq(kitchenTickets.id, ticketId))
        .returning();
      const saved = updated ?? row;
      afterCommit(context, () => {
        this.realtime.emitToBranch(saved.branchId, 'ticket.updated', {
          ticketId,
          stationId: saved.stationId,
          orderId: saved.orderId,
        });
      });
      if (status === 'done') {
        await this.announceIfReady(tx, context, saved);
      }
      return saved;
    });
    flushAfterCommit(context);
    const [view] = await this.withItems([ticket]);
    if (!view) {
      throw notFound('kitchen_ticket', ticketId);
    }
    return view;
  }

  /**
   * KDS-24: once every ticket of the order at a station that uses the screen is done, the counter
   * gets `order.ready` with the call number. Paper-only stations are not waited for: nobody marks
   * them done.
   */
  private async announceIfReady(
    tx: Executor,
    context: CommandContext,
    ticket: TicketRow,
  ): Promise<void> {
    const rows = await tx
      .select({ status: kitchenTickets.status, mode: kitchenStations.receiveMode })
      .from(kitchenTickets)
      .innerJoin(kitchenStations, eq(kitchenStations.id, kitchenTickets.stationId))
      .where(and(eq(kitchenTickets.orderId, ticket.orderId), eq(kitchenTickets.kind, 'order')));
    const tracked = rows.filter((row) => row.mode !== 'printer' && row.status !== 'cancelled');
    if (tracked.length === 0 || !tracked.every((row) => row.status === 'done')) {
      return;
    }
    await this.serving.recordReady(tx, context, ticket.orderId);
    afterCommit(context, () => {
      this.realtime.emitToBranch(ticket.branchId, 'order.ready', {
        orderId: ticket.orderId,
        queueNumber: ticket.queueNumber,
        queuePrefix: ticket.queuePrefix,
      });
    });
  }

  /**
   * KDS-25: a ticket finished by mistake goes back to the board; its lines are "preparing" again
   * and the counter stops calling the number. Only while the order is still in the kitchen.
   */
  async undo(context: CommandContext, ticketId: string): Promise<KitchenTicket> {
    const ticket = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.id, ticketId))
        .for('update');
      if (row?.branchId !== context.branchId) {
        throw notFound('kitchen_ticket', ticketId);
      }
      if (row.kind !== 'order' || row.status !== 'done') {
        throw new AppError('TICKET_NOT_DONE', `Ticket ${ticketId} is not done`);
      }
      if (!(await this.serving.isInKitchen(tx, row.orderId))) {
        throw new AppError('ORDER_NOT_IN_KITCHEN', `Order ${row.orderId} was handed out`);
      }
      const lines = await tx
        .update(kitchenTicketItems)
        .set({ status: 'preparing' })
        .where(
          and(eq(kitchenTicketItems.ticketId, ticketId), eq(kitchenTicketItems.status, 'done')),
        )
        .returning({ orderItemId: kitchenTicketItems.orderItemId });
      await this.serving.setKitchenProgress(
        tx,
        lines.map((line) => line.orderItemId),
        'preparing',
      );
      const [updated] = await tx
        .update(kitchenTickets)
        .set({ status: 'preparing', doneAt: null, doneBy: null, updatedAt: context.occurredAt })
        .where(eq(kitchenTickets.id, ticketId))
        .returning();
      const saved = updated ?? row;
      afterCommit(context, () => {
        this.realtime.emitToBranch(saved.branchId, 'ticket.updated', {
          ticketId,
          stationId: saved.stationId,
          orderId: saved.orderId,
        });
        this.realtime.emitToBranch(saved.branchId, 'order.updated', { orderId: saved.orderId });
      });
      return saved;
    });
    flushAfterCommit(context);
    const [view] = await this.withItems([ticket]);
    if (!view) {
      throw notFound('kitchen_ticket', ticketId);
    }
    this.audit.describe({
      entityType: 'kitchen_ticket',
      entityId: ticketId,
      before: { status: 'done' },
      after: { status: view.status, orderId: view.orderId, queueNumber: view.queueNumber },
      branchId: view.branchId,
    });
    return view;
  }

  /** The order was handed out: tickets still open (paper-only stations) close as done. */
  async closeForOrder(tx: Executor, context: CommandContext, orderId: string): Promise<void> {
    const open = await tx
      .update(kitchenTickets)
      .set({ status: 'done', doneAt: context.occurredAt, doneBy: context.actorUserId })
      .where(
        and(
          eq(kitchenTickets.orderId, orderId),
          eq(kitchenTickets.kind, 'order'),
          inArray(kitchenTickets.status, OPEN),
        ),
      )
      .returning();
    for (const ticket of open) {
      await tx
        .update(kitchenTicketItems)
        .set({ status: 'done' })
        .where(
          and(eq(kitchenTicketItems.ticketId, ticket.id), inArray(kitchenTicketItems.status, OPEN)),
        );
      afterCommit(context, () => {
        this.realtime.emitToBranch(ticket.branchId, 'ticket.updated', {
          ticketId: ticket.id,
          stationId: ticket.stationId,
          orderId,
        });
      });
    }
  }

  /** Recomputes a ticket's state from its lines (KDS-21). */
  async refreshStatus(tx: Executor, ticketId: string): Promise<KitchenTicketStatus> {
    const items = await tx
      .select({ status: kitchenTicketItems.status })
      .from(kitchenTicketItems)
      .where(eq(kitchenTicketItems.ticketId, ticketId));
    const status = ticketStatusOf(items);
    await tx
      .update(kitchenTickets)
      .set({ status, updatedAt: new Date() })
      .where(eq(kitchenTickets.id, ticketId));
    return status;
  }

  private async withItems(rows: readonly TicketRow[]): Promise<KitchenTicket[]> {
    if (rows.length === 0) {
      return [];
    }
    const items = await this.db
      .select()
      .from(kitchenTicketItems)
      .where(
        inArray(
          kitchenTicketItems.ticketId,
          rows.map((row) => row.id),
        ),
      );
    return rows.map((row) => toTicket(row, items));
  }

  /**
   * The split the POS printed, when every ticket names a live station of the branch, every line
   * belongs to what was sent, and no line is on two tickets. Otherwise null.
   */
  private deviceSplit(
    tickets: readonly DeviceKitchenTicket[] | null,
    lines: readonly OrderLine[],
    stations: readonly { id: string }[],
  ): { id: string; stationId: string; lines: OrderLine[] }[] | null {
    if (!tickets || tickets.length === 0) {
      return null;
    }
    const stationIds = new Set(stations.map((station) => station.id));
    const byId = new Map(lines.map((line) => [line.id, line]));
    const seen = new Set<string>();
    const groups: { id: string; stationId: string; lines: OrderLine[] }[] = [];
    for (const ticket of tickets) {
      if (!stationIds.has(ticket.stationId)) {
        return null;
      }
      const group: OrderLine[] = [];
      for (const itemId of ticket.itemIds) {
        const line = byId.get(itemId);
        if (!line || seen.has(itemId)) {
          return null;
        }
        seen.add(itemId);
        group.push(line);
      }
      groups.push({ id: ticket.id, stationId: ticket.stationId, lines: group });
    }
    return groups;
  }

  /** Splits with the branch routing and where each product sits in the menu now. */
  private async serverSplit(
    tx: Executor,
    lines: readonly OrderLine[],
    routing: Awaited<ReturnType<KitchenStationsService['routing']>>,
  ) {
    const productRows = await tx
      .select({ id: products.id, categoryId: products.categoryId })
      .from(products)
      .where(
        inArray(
          products.id,
          lines.map((line) => line.productId),
        ),
      );
    const categoryRows = await tx
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories)
      .where(
        inArray(
          categories.id,
          productRows.map((row) => row.categoryId),
        ),
      );
    const categoryOf = new Map(productRows.map((row) => [row.id, row.categoryId]));
    const parentOf = new Map(categoryRows.map((row) => [row.id, row.parentId]));
    const router = createKitchenRouter(routing, {
      categoryOf: (productId) => categoryOf.get(productId) ?? null,
      parentOf: (categoryId) => parentOf.get(categoryId) ?? null,
    });
    return splitByStation(lines, router);
  }
}
