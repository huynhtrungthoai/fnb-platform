import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNotNull, lt, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { getBusinessDayRange } from '@fnb/utils';

import { DB } from '../../db/database.js';
import { branchSettings } from '../branches/schema.js';
import { cashSessions } from '../cash/schema.js';
import { orderEvents, orderItems, orders } from '../orders/schema.js';
import { refunds } from '../payments/schema.js';
import { syncCommands } from '../sync/schema.js';
import { users } from '../users/schema.js';
import { toInt } from './report-period.js';
import { SalesQueries } from './sales-queries.js';

import type { Database } from '../../db/database.js';
import type { ReportFilter } from './report-period.js';
import type { LocalizedText } from '@fnb/contract';

/** A staff member as a control row names them; null when nobody is recorded. */
export interface PersonRef {
  id: string;
  name: string | null;
}

const person = (id: string | null, name: string | null): PersonRef | null =>
  id === null ? null : { id, name };

/** RPT-30 row before the branch is attached. */
export interface DiscountRecord {
  orderId: string;
  invoiceNumber: string;
  branchId: string;
  occurredAt: Date;
  target: 'item' | 'order';
  itemName: LocalizedText | null;
  amount: number;
  actor: PersonRef | null;
  approver: PersonRef | null;
  reason: string | null;
  isOffline: boolean;
}

/** RPT-31 row before the branch is attached. */
export interface VoidRecord {
  orderId: string;
  invoiceNumber: string;
  branchId: string;
  occurredAt: Date;
  target: 'item' | 'order';
  itemName: LocalizedText | null;
  quantity: number;
  amount: number;
  isAfterKitchen: boolean;
  actor: PersonRef | null;
  approver: PersonRef | null;
  reason: string | null;
  isOffline: boolean;
}

/** RPT-32 row before the branch is attached. */
export interface RefundRecord {
  refundId: string;
  code: string;
  orderId: string;
  invoiceNumber: string;
  branchId: string;
  occurredAt: Date;
  amount: number;
  isFull: boolean;
  actor: PersonRef | null;
  approver: PersonRef | null;
  reason: string;
  isOffline: boolean;
  flags: string[];
}

/** RPT-33 row before the branch is attached. */
export interface CashDifferenceRecord {
  sessionId: string;
  code: string;
  branchId: string;
  businessDate: string;
  openedBy: PersonRef;
  closedBy: PersonRef | null;
  closedAt: Date | null;
  expected: number;
  counted: number;
  difference: number;
  approvedBy: PersonRef | null;
  note: string | null;
}

/** RPT-34 row before the branch is attached. */
export interface FlaggedRecord {
  source: 'order' | 'refund' | 'command';
  id: string;
  label: string;
  orderId: string | null;
  branchId: string;
  occurredAt: Date;
  actor: PersonRef | null;
  amount: number | null;
  computedAmount: number | null;
  flags: string[];
}

const actors = alias(users, 'actor');
const approvers = alias(users, 'approver');
const closers = alias(users, 'closer');

/** Text of a key of the event's jsonb data. */
const dataText = (key: string) => sql<string | null>`${orderEvents.data} ->> ${key}`;

/**
 * Control report queries (RPT-30 → 34, M7-01). Discounts read the paid orders of the period
 * (their revenue day); voids the orders made in the period (a voided order has no revenue day);
 * refunds, sessions and flagged commands their own business day.
 */
@Injectable()
export class ControlQueries {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly sales: SalesQueries,
  ) {}

  /** RPT-30: the last discount set on each line and on each order, when it is still there. */
  async discounts(filter: ReportFilter): Promise<DiscountRecord[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const events = await this.db
      .select({
        orderId: orderEvents.orderId,
        invoiceNumber: orders.invoiceNumber,
        branchId: orders.branchId,
        type: orderEvents.type,
        itemId: dataText('itemId'),
        occurredAt: orderEvents.occurredAt,
        actorId: orderEvents.actorUserId,
        actorName: actors.fullName,
        approverId: orderEvents.approverUserId,
        approverName: approvers.fullName,
        reason: orderEvents.reason,
        isOffline: orderEvents.isOffline,
        orderDiscount: orders.orderDiscountAmount,
      })
      .from(orderEvents)
      .innerJoin(orders, eq(orders.id, orderEvents.orderId))
      .leftJoin(actors, eq(actors.id, orderEvents.actorUserId))
      .leftJoin(approvers, eq(approvers.id, orderEvents.approverUserId))
      .where(
        and(
          inArray(orderEvents.branchId, [...filter.branchIds]),
          inArray(orderEvents.type, ['discount_item', 'discount_order']),
          this.sales.paidOrders(filter),
        ),
      )
      .orderBy(orderEvents.occurredAt);
    // Later events replace earlier ones for the same line or order.
    const last = new Map<string, (typeof events)[number]>();
    for (const event of events) {
      last.set(
        `${event.orderId}:${event.type === 'discount_item' ? (event.itemId ?? '') : ''}`,
        event,
      );
    }
    const itemIds = [...last.values()]
      .map((event) => (event.type === 'discount_item' ? event.itemId : null))
      .filter((id): id is string => id !== null);
    const items =
      itemIds.length > 0
        ? await this.db
            .select({ id: orderItems.id, name: orderItems.name, discount: orderItems.itemDiscount })
            .from(orderItems)
            .where(inArray(orderItems.id, itemIds))
        : [];
    const itemOf = new Map(items.map((item) => [item.id, item]));
    const rows: DiscountRecord[] = [];
    for (const event of last.values()) {
      const isItem = event.type === 'discount_item';
      const item = isItem && event.itemId ? itemOf.get(event.itemId) : undefined;
      const amount = isItem ? (item?.discount ?? 0) : event.orderDiscount;
      if (amount <= 0) {
        continue;
      }
      rows.push({
        orderId: event.orderId,
        invoiceNumber: event.invoiceNumber,
        branchId: event.branchId,
        occurredAt: event.occurredAt,
        target: isItem ? 'item' : 'order',
        itemName: item?.name ?? null,
        amount,
        actor: person(event.actorId, event.actorName),
        approver: person(event.approverId, event.approverName),
        reason: event.reason,
        isOffline: event.isOffline,
      });
    }
    return rows.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  }

  /** RPT-31: lines and orders voided, on orders made in the period. */
  async voids(filter: ReportFilter): Promise<VoidRecord[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const events = await this.db
      .select({
        orderId: orderEvents.orderId,
        invoiceNumber: orders.invoiceNumber,
        branchId: orders.branchId,
        type: orderEvents.type,
        itemId: dataText('itemId'),
        occurredAt: orderEvents.occurredAt,
        actorId: orderEvents.actorUserId,
        actorName: actors.fullName,
        approverId: orderEvents.approverUserId,
        approverName: approvers.fullName,
        reason: orderEvents.reason,
        isOffline: orderEvents.isOffline,
        orderAmount: orders.itemsGross,
        // A whole order counts as voided after the kitchen when it had been sent there.
        wasSent: sql<boolean>`exists (select 1 from ${orderEvents} as sent where sent.order_id = ${orderEvents.orderId} and sent.type = 'sent_to_kitchen' and sent.occurred_at <= ${orderEvents.occurredAt})`,
      })
      .from(orderEvents)
      .innerJoin(orders, eq(orders.id, orderEvents.orderId))
      .leftJoin(actors, eq(actors.id, orderEvents.actorUserId))
      .leftJoin(approvers, eq(approvers.id, orderEvents.approverUserId))
      .where(
        and(
          inArray(orderEvents.branchId, [...filter.branchIds]),
          inArray(orderEvents.type, ['void_item', 'voided']),
          gte(orders.businessDate, filter.from),
          lte(orders.businessDate, filter.to),
          filter.orderType ? eq(orders.orderType, filter.orderType) : undefined,
        ),
      )
      .orderBy(desc(orderEvents.occurredAt));
    const itemIds = events
      .map((event) => (event.type === 'void_item' ? event.itemId : null))
      .filter((id): id is string => id !== null);
    const items =
      itemIds.length > 0
        ? await this.db
            .select({
              id: orderItems.id,
              name: orderItems.name,
              quantity: orderItems.quantity,
              gross: orderItems.gross,
            })
            .from(orderItems)
            .where(inArray(orderItems.id, itemIds))
        : [];
    const itemOf = new Map(items.map((item) => [item.id, item]));
    return events.map((event) => {
      const isItem = event.type === 'void_item';
      const item = isItem && event.itemId ? itemOf.get(event.itemId) : undefined;
      return {
        orderId: event.orderId,
        invoiceNumber: event.invoiceNumber,
        branchId: event.branchId,
        occurredAt: event.occurredAt,
        target: isItem ? ('item' as const) : ('order' as const),
        itemName: item?.name ?? null,
        quantity: isItem ? (item?.quantity ?? 0) : 0,
        amount: isItem ? (item?.gross ?? 0) : event.orderAmount,
        // POS-21: a line is voided with a permission only once it is in the kitchen.
        isAfterKitchen: isItem || event.wasSent,
        actor: person(event.actorId, event.actorName),
        approver: person(event.approverId, event.approverName),
        reason: event.reason,
        isOffline: event.isOffline,
      };
    });
  }

  /** RPT-32: refunds given in the period. */
  async refunds(filter: ReportFilter): Promise<RefundRecord[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        refundId: refunds.id,
        code: refunds.code,
        orderId: refunds.orderId,
        invoiceNumber: orders.invoiceNumber,
        branchId: refunds.branchId,
        occurredAt: refunds.occurredAt,
        amount: refunds.amount,
        isFull: refunds.isFull,
        actorId: refunds.createdBy,
        actorName: actors.fullName,
        approverId: refunds.approvedBy,
        approverName: approvers.fullName,
        reason: refunds.reason,
        isOffline: refunds.isOffline,
        flags: refunds.flags,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .leftJoin(actors, eq(actors.id, refunds.createdBy))
      .leftJoin(approvers, eq(approvers.id, refunds.approvedBy))
      .where(
        and(
          inArray(refunds.branchId, [...filter.branchIds]),
          gte(refunds.businessDate, filter.from),
          lte(refunds.businessDate, filter.to),
          filter.orderType ? eq(orders.orderType, filter.orderType) : undefined,
        ),
      )
      .orderBy(desc(refunds.occurredAt));
    return rows.map(({ actorId, actorName, approverId, approverName, ...row }) => ({
      ...row,
      actor: person(actorId, actorName),
      approver: person(approverId, approverName),
    }));
  }

  /** RPT-33: sessions of the period closed with a count. */
  async cashDifferences(filter: ReportFilter): Promise<CashDifferenceRecord[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        sessionId: cashSessions.id,
        code: cashSessions.code,
        branchId: cashSessions.branchId,
        businessDate: cashSessions.businessDate,
        openedById: cashSessions.openedBy,
        openedByName: users.fullName,
        closedById: cashSessions.closedBy,
        closedByName: closers.fullName,
        closedAt: cashSessions.closedAt,
        expected: cashSessions.expectedAmount,
        counted: cashSessions.countedAmount,
        difference: cashSessions.difference,
        approvedById: cashSessions.approvedBy,
        approvedByName: approvers.fullName,
        closeNote: cashSessions.closeNote,
        approvalNote: cashSessions.approvalNote,
      })
      .from(cashSessions)
      .leftJoin(users, eq(users.id, cashSessions.openedBy))
      .leftJoin(closers, eq(closers.id, cashSessions.closedBy))
      .leftJoin(approvers, eq(approvers.id, cashSessions.approvedBy))
      .where(
        and(
          inArray(cashSessions.branchId, [...filter.branchIds]),
          gte(cashSessions.businessDate, filter.from),
          lte(cashSessions.businessDate, filter.to),
          isNotNull(cashSessions.difference),
        ),
      )
      .orderBy(desc(cashSessions.closedAt));
    return rows.map((row) => ({
      sessionId: row.sessionId,
      code: row.code,
      branchId: row.branchId,
      businessDate: row.businessDate,
      openedBy: { id: row.openedById, name: row.openedByName },
      closedBy: person(row.closedById, row.closedByName),
      closedAt: row.closedAt,
      expected: row.expected ?? 0,
      counted: row.counted ?? 0,
      difference: row.difference ?? 0,
      approvedBy: person(row.approvedById, row.approvedByName),
      note: row.approvalNote ?? row.closeNote,
    }));
  }

  /**
   * RPT-34: flagged orders made in the period, flagged refunds (D-66) and flagged sync commands
   * of the period. A command whose order or refund is already listed is not listed again.
   */
  async flagged(filter: ReportFilter): Promise<FlaggedRecord[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const hasFlags = (column: typeof orders.flags | typeof refunds.flags) =>
      sql`jsonb_array_length(${column}) > 0`;
    const flaggedOrders = await this.db
      .select({
        id: orders.id,
        invoiceNumber: orders.invoiceNumber,
        branchId: orders.branchId,
        occurredAt: orders.occurredAt,
        actorId: orders.createdBy,
        actorName: actors.fullName,
        total: orders.total,
        computedTotal: orders.computedTotal,
        flags: orders.flags,
      })
      .from(orders)
      .leftJoin(actors, eq(actors.id, orders.createdBy))
      .where(
        and(
          inArray(orders.branchId, [...filter.branchIds]),
          gte(orders.businessDate, filter.from),
          lte(orders.businessDate, filter.to),
          hasFlags(orders.flags),
        ),
      );
    const flaggedRefunds = await this.db
      .select({
        id: refunds.id,
        code: refunds.code,
        orderId: refunds.orderId,
        branchId: refunds.branchId,
        occurredAt: refunds.occurredAt,
        actorId: refunds.createdBy,
        actorName: actors.fullName,
        amount: refunds.amount,
        flags: refunds.flags,
      })
      .from(refunds)
      .leftJoin(actors, eq(actors.id, refunds.createdBy))
      .where(
        and(
          inArray(refunds.branchId, [...filter.branchIds]),
          gte(refunds.businessDate, filter.from),
          lte(refunds.businessDate, filter.to),
          hasFlags(refunds.flags),
        ),
      );
    // Commands keep no business day: read them over each branch's business days in UTC.
    const settings = await this.db
      .select({
        branchId: branchSettings.branchId,
        timezone: branchSettings.timezone,
        cutoff: branchSettings.dayCutoffTime,
      })
      .from(branchSettings)
      .where(inArray(branchSettings.branchId, [...filter.branchIds]));
    const windows = settings.map((row) => {
      const start = getBusinessDayRange(filter.from, row.timezone, row.cutoff).start;
      const end = getBusinessDayRange(filter.to, row.timezone, row.cutoff).end;
      return and(
        eq(syncCommands.branchId, row.branchId),
        gte(syncCommands.occurredAt, start),
        lt(syncCommands.occurredAt, end),
      );
    });
    const commands =
      windows.length > 0
        ? await this.db
            .select({
              id: syncCommands.id,
              type: syncCommands.type,
              aggregateId: syncCommands.aggregateId,
              branchId: syncCommands.branchId,
              occurredAt: syncCommands.occurredAt,
              actorId: syncCommands.actorUserId,
              actorName: actors.fullName,
              flags: syncCommands.flags,
            })
            .from(syncCommands)
            .leftJoin(actors, eq(actors.id, syncCommands.actorUserId))
            .where(and(eq(syncCommands.outcome, 'flagged'), or(...windows)))
        : [];
    const listed = new Set([
      ...flaggedOrders.map((row) => row.id),
      ...flaggedRefunds.map((row) => row.orderId),
      ...flaggedRefunds.map((row) => row.id),
    ]);
    const rows: FlaggedRecord[] = [
      ...flaggedOrders.map((row) => ({
        source: 'order' as const,
        id: row.id,
        label: row.invoiceNumber,
        orderId: row.id,
        branchId: row.branchId,
        occurredAt: row.occurredAt,
        actor: person(row.actorId, row.actorName),
        amount: row.total,
        computedAmount: row.computedTotal,
        flags: row.flags,
      })),
      ...flaggedRefunds.map((row) => ({
        source: 'refund' as const,
        id: row.id,
        label: row.code,
        orderId: row.orderId,
        branchId: row.branchId,
        occurredAt: row.occurredAt,
        actor: person(row.actorId, row.actorName),
        amount: row.amount,
        computedAmount: null,
        flags: row.flags,
      })),
      ...commands
        .filter((row) => row.aggregateId === null || !listed.has(row.aggregateId))
        .map((row) => ({
          source: 'command' as const,
          id: row.id,
          label: row.type,
          orderId: null,
          branchId: row.branchId,
          occurredAt: row.occurredAt,
          actor: person(row.actorId, row.actorName),
          amount: null,
          computedAmount: null,
          flags: row.flags,
        })),
    ];
    return rows.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  }

  /** Paid orders with flags, by branch, for the comparison (RPT-03). */
  async flaggedOrderCountByBranch(filter: ReportFilter): Promise<Map<string, number>> {
    if (filter.branchIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ branchId: orders.branchId, count: sql<string>`count(*)` })
      .from(orders)
      .where(and(this.sales.paidOrders(filter), sql`jsonb_array_length(${orders.flags}) > 0`))
      .groupBy(orders.branchId);
    return new Map(rows.map((row) => [row.branchId, toInt(row.count)]));
  }
}
