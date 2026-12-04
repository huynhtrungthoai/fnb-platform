import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { DB } from '../../db/database.js';
import { cashSessions } from '../cash/schema.js';
import { devices } from '../devices/schema.js';
import { users } from '../users/schema.js';
import {
  invoiceCounters,
  orderEvents,
  orderItemModifiers,
  orderItems,
  orderReasons,
  orders,
  orderSurcharges,
  queueCounters,
} from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { OrderListQuery, ReasonKind } from '@fnb/contract';
import type { SQL } from 'drizzle-orm';

/** An order row. */
export type OrderRow = typeof orders.$inferSelect;
/** A line row. */
export type OrderItemRow = typeof orderItems.$inferSelect;
/** An option row of a line. */
export type OrderItemModifierRow = typeof orderItemModifiers.$inferSelect;
/** A surcharge row. */
export type OrderSurchargeRow = typeof orderSurcharges.$inferSelect;

/** An order with its lines, their options and its surcharges. */
export interface OrderAggregate {
  order: OrderRow;
  items: (OrderItemRow & { modifiers: OrderItemModifierRow[] })[];
  surcharges: OrderSurchargeRow[];
}

/** Values of a new order row. */
export type NewOrderRow = typeof orders.$inferInsert;
/** Values of a new line row. */
export type NewOrderItemRow = typeof orderItems.$inferInsert;
/** Values of a new option row. */
export type NewOrderItemModifierRow = typeof orderItemModifiers.$inferInsert;
/** Values of a new surcharge row. */
export type NewOrderSurchargeRow = typeof orderSurcharges.$inferInsert;
/** Values of a new history row. */
export type NewOrderEventRow = typeof orderEvents.$inferInsert;

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/** Queries on the order tables. Only the `orders` module writes them. */
@Injectable()
export class OrdersRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** The order row alone; `forUpdate` locks it until the transaction ends. */
  async findRow(
    id: string,
    executor: Executor = this.db,
    forUpdate = false,
  ): Promise<OrderRow | undefined> {
    const query = executor.select().from(orders).where(eq(orders.id, id));
    const [row] = forUpdate ? await query.for('update') : await query;
    return row;
  }

  /** The order with everything on it. */
  async findAggregate(
    id: string,
    executor: Executor = this.db,
    forUpdate = false,
  ): Promise<OrderAggregate | undefined> {
    const order = await this.findRow(id, executor, forUpdate);
    if (!order) {
      return undefined;
    }
    const items = await executor
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, id))
      .orderBy(asc(orderItems.sortOrder));
    const itemIds = items.map((item) => item.id);
    const modifiers =
      itemIds.length === 0
        ? []
        : await executor
            .select()
            .from(orderItemModifiers)
            .where(inArray(orderItemModifiers.orderItemId, itemIds))
            .orderBy(asc(orderItemModifiers.sortOrder));
    const surcharges = await executor
      .select()
      .from(orderSurcharges)
      .where(eq(orderSurcharges.orderId, id))
      .orderBy(asc(orderSurcharges.sortOrder));
    return {
      order,
      items: items.map((item) => ({
        ...item,
        modifiers: modifiers.filter((modifier) => modifier.orderItemId === item.id),
      })),
      surcharges,
    };
  }

  async insertOrder(executor: Executor, values: NewOrderRow): Promise<void> {
    await executor.insert(orders).values(values);
  }

  async updateOrder(executor: Executor, id: string, values: Partial<NewOrderRow>): Promise<void> {
    await executor.update(orders).set(values).where(eq(orders.id, id));
  }

  /** Replaces every line of an order (only drafts are edited, so no line has a history yet). */
  async replaceLines(
    executor: Executor,
    orderId: string,
    items: readonly NewOrderItemRow[],
    modifiers: readonly NewOrderItemModifierRow[],
  ): Promise<void> {
    await executor.delete(orderItems).where(eq(orderItems.orderId, orderId));
    if (items.length > 0) {
      await executor.insert(orderItems).values([...items]);
    }
    if (modifiers.length > 0) {
      await executor.insert(orderItemModifiers).values([...modifiers]);
    }
  }

  async replaceSurcharges(
    executor: Executor,
    orderId: string,
    surcharges: readonly NewOrderSurchargeRow[],
  ): Promise<void> {
    await executor.delete(orderSurcharges).where(eq(orderSurcharges.orderId, orderId));
    if (surcharges.length > 0) {
      await executor.insert(orderSurcharges).values([...surcharges]);
    }
  }

  async updateItem(
    executor: Executor,
    id: string,
    values: Partial<NewOrderItemRow>,
  ): Promise<void> {
    await executor.update(orderItems).set(values).where(eq(orderItems.id, id));
  }

  /** Orders of a business day handed to their customer at the counter (M4-09). */
  async countServed(branchId: string, businessDate: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(distinct ${orderEvents.orderId})::int` })
      .from(orderEvents)
      .innerJoin(orders, eq(orders.id, orderEvents.orderId))
      .where(
        and(
          eq(orders.branchId, branchId),
          eq(orders.businessDate, businessDate),
          eq(orderEvents.type, 'handed_over'),
        ),
      );
    return row?.count ?? 0;
  }

  async insertEvent(executor: Executor, values: NewOrderEventRow): Promise<void> {
    await executor.insert(orderEvents).values(values);
  }

  /** Inserts an event whose id the device made; false when that id is already recorded. */
  async insertEventOnce(executor: Executor, values: NewOrderEventRow): Promise<boolean> {
    const rows = await executor
      .insert(orderEvents)
      .values(values)
      .onConflictDoNothing({ target: orderEvents.id })
      .returning({ id: orderEvents.id });
    return rows.length > 0;
  }

  /** History of an order, oldest first, with the names of who did and who approved. */
  async events(
    orderId: string,
  ): Promise<
    (typeof orderEvents.$inferSelect & { actorName: string | null; approverName: string | null })[]
  > {
    const approvers = alias(users, 'approvers');
    const rows = await this.db
      .select({ event: orderEvents, actorName: users.fullName, approverName: approvers.fullName })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.actorUserId))
      .leftJoin(approvers, eq(approvers.id, orderEvents.approverUserId))
      .where(eq(orderEvents.orderId, orderId))
      .orderBy(asc(orderEvents.occurredAt), asc(orderEvents.id));
    return rows.map((row) => ({
      ...row.event,
      actorName: row.actorName,
      approverName: row.approverName,
    }));
  }

  /** Key figures of one business day of a branch (Admin BH1). */
  async daySummary(
    branchId: string,
    businessDate: string,
  ): Promise<{
    paidOrders: number;
    collected: number;
    inKitchen: number;
    voided: number;
    refunded: number;
  }> {
    const [row] = await this.db
      .select({
        paidOrders: sql<number>`count(*) filter (where ${orders.paidAmount} > 0)::int`,
        // A bigint sum comes back from the driver as a string.
        collected: sql<string>`coalesce(sum(${orders.paidAmount} - ${orders.refundedAmount}), 0)::bigint`,
        inKitchen: sql<number>`count(*) filter (where ${orders.status} = 'sent')::int`,
        voided: sql<number>`count(*) filter (where ${orders.status} = 'voided' and ${orders.voidReason} is not null)::int`,
        refunded: sql<number>`count(*) filter (where ${orders.refundedAmount} > 0)::int`,
      })
      .from(orders)
      .where(and(eq(orders.branchId, branchId), eq(orders.businessDate, businessDate)));
    return {
      paidOrders: row?.paidOrders ?? 0,
      collected: Number(row?.collected ?? '0'),
      inKitchen: row?.inKitchen ?? 0,
      voided: row?.voided ?? 0,
      refunded: row?.refunded ?? 0,
    };
  }

  /** Orders of a branch, newest first (POS-40). */
  async list(
    branchId: string,
    query: OrderListQuery,
    limit: number,
    offset: number,
  ): Promise<{
    rows: (OrderRow & { createdByName: string | null; deviceCode: string | null })[];
    total: number;
  }> {
    const conditions: SQL[] = [eq(orders.branchId, branchId)];
    if (query.businessDate) conditions.push(eq(orders.businessDate, query.businessDate));
    if (query.status) conditions.push(eq(orders.status, query.status));
    if (query.paymentStatus) conditions.push(eq(orders.paymentStatus, query.paymentStatus));
    if (query.orderType) conditions.push(eq(orders.orderType, query.orderType));
    if (query.cashSessionId) conditions.push(eq(orders.cashSessionId, query.cashSessionId));
    if (query.deviceId) conditions.push(eq(orders.deviceId, query.deviceId));
    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`;
      const search = or(
        ilike(orders.invoiceNumber, pattern),
        ilike(sql`${orders.queueNumber}::text`, pattern),
        ilike(orders.customerPhone, pattern),
        // M3-41: a refund code (or the provisional one on the slip) finds its order. Raw SQL
        // because `refunds` belongs to the payments module, which depends on this one.
        sql`exists (select 1 from refunds r where r.order_id = ${orders.id}
          and (r.code ilike ${pattern} or r.provisional_code ilike ${pattern}))`,
      );
      if (search) conditions.push(search);
    }
    const where = and(...conditions);
    const [rows, totals] = await Promise.all([
      this.db
        .select({ order: orders, createdByName: users.fullName, deviceCode: devices.code })
        .from(orders)
        .leftJoin(users, eq(users.id, orders.createdBy))
        .leftJoin(devices, eq(devices.id, orders.deviceId))
        .where(where)
        .orderBy(desc(orders.occurredAt), desc(orders.id))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(orders).where(where),
    ]);
    return {
      rows: rows.map((row) => ({
        ...row.order,
        createdByName: row.createdByName,
        deviceCode: row.deviceCode,
      })),
      total: totals[0]?.total ?? 0,
    };
  }

  /** Live reasons offered at a branch: the shared ones and the branch's own (POS-24). */
  reasons(branchId: string, kind?: ReasonKind): Promise<(typeof orderReasons.$inferSelect)[]> {
    const conditions: SQL[] = [isNull(orderReasons.deletedAt)];
    const scope = or(isNull(orderReasons.branchId), eq(orderReasons.branchId, branchId));
    if (scope) conditions.push(scope);
    if (kind) conditions.push(eq(orderReasons.kind, kind));
    return this.db
      .select()
      .from(orderReasons)
      .where(and(...conditions))
      .orderBy(asc(orderReasons.kind), asc(orderReasons.sortOrder), asc(orderReasons.createdAt));
  }

  /** Open session of a device (read only: the `cash` module owns sessions). */
  async openSessionId(deviceId: string, executor: Executor = this.db): Promise<string | null> {
    const [row] = await executor
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(and(eq(cashSessions.deviceId, deviceId), eq(cashSessions.status, 'open')));
    return row?.id ?? null;
  }

  /** Puts the device's unpaid orders without a session on a session (carried over, CASH-08). */
  async attachUnassigned(
    executor: Executor,
    deviceId: string,
    sessionId: string,
  ): Promise<string[]> {
    const rows = await executor
      .update(orders)
      .set({ cashSessionId: sessionId })
      .where(
        and(
          eq(orders.deviceId, deviceId),
          isNull(orders.cashSessionId),
          inArray(orders.paymentStatus, ['unpaid', 'partially_paid']),
          sql`${orders.status} <> 'voided'`,
        ),
      )
      .returning({ id: orders.id });
    return rows.map((row) => row.id);
  }

  /** Takes orders off their session (CASH-08). */
  async detach(executor: Executor, orderIds: readonly string[]): Promise<void> {
    if (orderIds.length > 0) {
      await executor
        .update(orders)
        .set({ cashSessionId: null })
        .where(inArray(orders.id, [...orderIds]));
    }
  }

  /** Code of a device (read only: the `devices` module owns devices). */
  async deviceCode(deviceId: string, executor: Executor = this.db): Promise<string | null> {
    const [row] = await executor
      .select({ code: devices.code })
      .from(devices)
      .where(eq(devices.id, deviceId));
    return row?.code ?? null;
  }

  async invoiceTaken(invoiceNumber: string, executor: Executor = this.db): Promise<boolean> {
    const [row] = await executor
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.invoiceNumber, invoiceNumber));
    return row !== undefined;
  }

  /** Highest invoice number received from a device (SYNC-06). */
  async lastInvoiceNumber(deviceId: string, executor: Executor = this.db): Promise<number> {
    const [row] = await executor
      .select({ last: invoiceCounters.lastNumber })
      .from(invoiceCounters)
      .where(eq(invoiceCounters.deviceId, deviceId));
    return row?.last ?? 0;
  }

  /** Raises the device's counter to `number` if it is higher. */
  async recordInvoiceNumber(
    executor: Executor,
    deviceId: string,
    branchId: string,
    number: number,
  ): Promise<void> {
    await executor
      .insert(invoiceCounters)
      .values({ deviceId, branchId, lastNumber: number })
      .onConflictDoUpdate({
        target: invoiceCounters.deviceId,
        set: {
          lastNumber: sql`greatest(${invoiceCounters.lastNumber}, ${number})`,
          updatedAt: new Date(),
        },
      });
  }

  /** Next call number of a branch and business day (POS-09), atomic. */
  async nextQueueNumber(
    executor: Executor,
    branchId: string,
    businessDate: string,
  ): Promise<number> {
    const [row] = await executor
      .insert(queueCounters)
      .values({ branchId, businessDate, lastNumber: 1 })
      .onConflictDoUpdate({
        target: [queueCounters.branchId, queueCounters.businessDate],
        set: { lastNumber: sql`${queueCounters.lastNumber} + 1`, updatedAt: new Date() },
      })
      .returning({ number: queueCounters.lastNumber });
    return row?.number ?? 1;
  }
}
