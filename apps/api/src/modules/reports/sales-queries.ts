import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import { branchSettings } from '../branches/schema.js';
import { cashSessions } from '../cash/schema.js';
import { orderEvents, orderItems, orders } from '../orders/schema.js';
import { payments, refunds } from '../payments/schema.js';
import { users } from '../users/schema.js';
import { average, toInt, toNullableInt } from './report-period.js';

import type { Database } from '../../db/database.js';
import type { ReportFilter } from './report-period.js';
import type {
  LocalizedText,
  OrderType,
  PaymentMethod,
  SalesBreakdown,
  SalesGroupBy,
} from '@fnb/contract';
import type { SQL } from 'drizzle-orm';

/** Money of the paid orders of a group, before refunds. */
interface OrderSums {
  orderCount: number;
  guestCount: number | null;
  gross: number;
  discount: number;
  serviceCharge: number;
  surcharge: number;
  tax: number;
  rounding: number;
  tip: number;
  collected: number;
}

/** Money taken or given back, grouped by a key. */
export interface MoneyByKey<K> {
  key: K;
  amount: number;
  count: number;
}

/** A session with the money it took. */
export interface SessionSums {
  sessionId: string;
  code: string;
  branchId: string;
  openedBy: string;
  openedByName: string | null;
  openedAt: Date;
  closedAt: Date | null;
  businessDate: string;
  amount: number;
  paymentCount: number;
}

/**
 * Report query layer (M7-01). Every query reads the stored business day (`paid_business_date` of
 * orders, `business_date` of payments, refunds and sessions), never the current cutoff (17), and
 * hits the `(branch_id, business_date)` indexes of migration 0028. Phase 1 reads the tables
 * directly; summary tables wait until a report measures over 2 seconds (17, M7-01 benchmark).
 */
@Injectable()
export class SalesQueries {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Paid, not voided orders whose revenue falls in the period. */
  paidOrders(filter: ReportFilter): SQL {
    return (
      and(
        inArray(orders.branchId, [...filter.branchIds]),
        isNotNull(orders.paidBusinessDate),
        gte(orders.paidBusinessDate, filter.from),
        lte(orders.paidBusinessDate, filter.to),
        ne(orders.status, 'voided'),
        filter.orderType ? eq(orders.orderType, filter.orderType) : undefined,
      ) ?? sql`true`
    );
  }

  /** Refunds given in the period, on orders of the type when filtered. */
  private refundsIn(filter: ReportFilter): SQL {
    return (
      and(
        inArray(refunds.branchId, [...filter.branchIds]),
        gte(refunds.businessDate, filter.from),
        lte(refunds.businessDate, filter.to),
        filter.orderType ? eq(orders.orderType, filter.orderType) : undefined,
      ) ?? sql`true`
    );
  }

  /** Payments taken in the period, on orders of the type when filtered. */
  private paymentsIn(filter: ReportFilter): SQL {
    return (
      and(
        inArray(payments.branchId, [...filter.branchIds]),
        gte(payments.businessDate, filter.from),
        lte(payments.businessDate, filter.to),
        filter.orderType ? eq(orders.orderType, filter.orderType) : undefined,
      ) ?? sql`true`
    );
  }

  private readonly orderSumColumns = {
    orderCount: sql<string>`count(*)`,
    guestCount: sql<string | null>`sum(${orders.guestCount})`,
    gross: sql<string>`coalesce(sum(${orders.itemsGross}), 0)`,
    discount: sql<string>`coalesce(sum(${orders.itemDiscount} + ${orders.promotionDiscount} + ${orders.orderDiscountAmount}), 0)`,
    serviceCharge: sql<string>`coalesce(sum(${orders.serviceCharge}), 0)`,
    surcharge: sql<string>`coalesce(sum(${orders.surchargeTotal}), 0)`,
    tax: sql<string>`coalesce(sum(${orders.taxTotal}), 0)`,
    rounding: sql<string>`coalesce(sum(${orders.roundingAmount}), 0)`,
    tip: sql<string>`coalesce(sum(${orders.tipAmount}), 0)`,
    collected: sql<string>`coalesce(sum(${orders.total}), 0)`,
  };

  private toOrderSums(row: Partial<Record<keyof OrderSums, string | null>> | undefined): OrderSums {
    return {
      orderCount: toInt(row?.orderCount),
      guestCount: toNullableInt(row?.guestCount),
      gross: toInt(row?.gross),
      discount: toInt(row?.discount),
      serviceCharge: toInt(row?.serviceCharge),
      surcharge: toInt(row?.surcharge),
      tax: toInt(row?.tax),
      rounding: toInt(row?.rounding),
      tip: toInt(row?.tip),
      collected: toInt(row?.collected),
    };
  }

  /** RPT-15: the revenue breakdown of the period. */
  async breakdown(filter: ReportFilter): Promise<SalesBreakdown> {
    if (filter.branchIds.length === 0) {
      return withRefund(this.toOrderSums(undefined), 0);
    }
    const [sums] = await this.db
      .select(this.orderSumColumns)
      .from(orders)
      .where(this.paidOrders(filter));
    const [refund] = await this.db
      .select({ amount: sql<string>`coalesce(sum(${refunds.amount}), 0)` })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(this.refundsIn(filter));
    return withRefund(this.toOrderSums(sums), toInt(refund?.amount));
  }

  /** RPT-15 by branch, for the comparison and the dashboard of every branch. */
  async breakdownByBranch(filter: ReportFilter): Promise<Map<string, SalesBreakdown>> {
    const result = new Map<string, SalesBreakdown>();
    if (filter.branchIds.length === 0) {
      return result;
    }
    const rows = await this.db
      .select({ branchId: orders.branchId, ...this.orderSumColumns })
      .from(orders)
      .where(this.paidOrders(filter))
      .groupBy(orders.branchId);
    const refundRows = await this.db
      .select({
        branchId: refunds.branchId,
        amount: sql<string>`coalesce(sum(${refunds.amount}), 0)`,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(this.refundsIn(filter))
      .groupBy(refunds.branchId);
    const refundOf = new Map(refundRows.map((row) => [row.branchId, toInt(row.amount)]));
    for (const branchId of filter.branchIds) {
      const row = rows.find((entry) => entry.branchId === branchId);
      result.set(branchId, withRefund(this.toOrderSums(row), refundOf.get(branchId) ?? 0));
    }
    return result;
  }

  /** RPT-10: net revenue and orders by day, week (from Monday) or month. */
  async series(
    filter: ReportFilter,
    groupBy: SalesGroupBy,
  ): Promise<{ period: string; net: number; orderCount: number }[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const bucket = (column: typeof orders.paidBusinessDate | typeof refunds.businessDate) =>
      groupBy === 'day'
        ? sql<string>`to_char(${column}, 'YYYY-MM-DD')`
        : // Inlined, not a parameter: PostgreSQL matches GROUP BY to SELECT by text. Safe, the
          // value is one of the `SalesGroupBy` literals.
          sql<string>`to_char(date_trunc(${sql.raw(`'${groupBy}'`)}, ${column}), 'YYYY-MM-DD')`;
    const orderBucket = bucket(orders.paidBusinessDate);
    const sales = await this.db
      .select({
        period: orderBucket,
        orderCount: sql<string>`count(*)`,
        sold: sql<string>`coalesce(sum(${orders.itemsGross} - ${orders.itemDiscount} - ${orders.promotionDiscount} - ${orders.orderDiscountAmount}), 0)`,
      })
      .from(orders)
      .where(this.paidOrders(filter))
      .groupBy(orderBucket);
    const refundBucket = bucket(refunds.businessDate);
    const given = await this.db
      .select({ period: refundBucket, amount: sql<string>`coalesce(sum(${refunds.amount}), 0)` })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(this.refundsIn(filter))
      .groupBy(refundBucket);
    const points = new Map<string, { net: number; orderCount: number }>();
    for (const row of sales) {
      points.set(row.period, { net: toInt(row.sold), orderCount: toInt(row.orderCount) });
    }
    for (const row of given) {
      const point = points.get(row.period) ?? { net: 0, orderCount: 0 };
      points.set(row.period, { ...point, net: point.net - toInt(row.amount) });
    }
    return [...points.entries()]
      .map(([period, point]) => ({ period, ...point }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }

  /** RPT-11: net revenue and orders by order type. */
  async byOrderType(
    filter: ReportFilter,
  ): Promise<{ orderType: OrderType; net: number; orderCount: number }[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const sales = await this.db
      .select({
        orderType: orders.orderType,
        orderCount: sql<string>`count(*)`,
        sold: sql<string>`coalesce(sum(${orders.itemsGross} - ${orders.itemDiscount} - ${orders.promotionDiscount} - ${orders.orderDiscountAmount}), 0)`,
      })
      .from(orders)
      .where(this.paidOrders(filter))
      .groupBy(orders.orderType);
    const given = await this.db
      .select({
        orderType: orders.orderType,
        amount: sql<string>`coalesce(sum(${refunds.amount}), 0)`,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(this.refundsIn(filter))
      .groupBy(orders.orderType);
    const types = new Set<OrderType>([
      ...sales.map((row) => row.orderType),
      ...given.map((row) => row.orderType),
    ]);
    return [...types].map((orderType) => {
      const sold = sales.find((row) => row.orderType === orderType);
      const refund = given.find((row) => row.orderType === orderType);
      return {
        orderType,
        net: toInt(sold?.sold) - toInt(refund?.amount),
        orderCount: toInt(sold?.orderCount),
      };
    });
  }

  /** RPT-12: money taken by method (tips and rounding apart). */
  async paymentsByMethod(filter: ReportFilter): Promise<MoneyByKey<PaymentMethod>[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        key: payments.method,
        amount: sql<string>`coalesce(sum(${payments.amount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(this.paymentsIn(filter))
      .groupBy(payments.method);
    return rows.map((row) => ({
      key: row.key,
      amount: toInt(row.amount),
      count: toInt(row.count),
    }));
  }

  /** RPT-12: money given back by method. */
  async refundsByMethod(filter: ReportFilter): Promise<MoneyByKey<PaymentMethod>[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        key: refunds.method,
        amount: sql<string>`coalesce(sum(${refunds.amount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(this.refundsIn(filter))
      .groupBy(refunds.method);
    return rows.map((row) => ({
      key: row.key,
      amount: toInt(row.amount),
      count: toInt(row.count),
    }));
  }

  /** RPT-13: money taken in each cashier session of the period. */
  async paymentsBySession(filter: ReportFilter): Promise<SessionSums[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        sessionId: cashSessions.id,
        code: cashSessions.code,
        branchId: cashSessions.branchId,
        openedBy: cashSessions.openedBy,
        openedByName: users.fullName,
        openedAt: cashSessions.openedAt,
        closedAt: cashSessions.closedAt,
        businessDate: cashSessions.businessDate,
        amount: sql<string>`coalesce(sum(${payments.amount}), 0)`,
        paymentCount: sql<string>`count(*)`,
      })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .innerJoin(cashSessions, eq(cashSessions.id, payments.cashSessionId))
      .leftJoin(users, eq(users.id, cashSessions.openedBy))
      .where(this.paymentsIn(filter))
      .groupBy(cashSessions.id, users.fullName)
      .orderBy(desc(cashSessions.openedAt));
    return rows.map((row) => ({
      ...row,
      amount: toInt(row.amount),
      paymentCount: toInt(row.paymentCount),
    }));
  }

  /** RPT-13: money given back from each cashier session of the period. */
  async refundsBySession(filter: ReportFilter): Promise<MoneyByKey<string>[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        key: refunds.cashSessionId,
        amount: sql<string>`coalesce(sum(${refunds.amount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(and(this.refundsIn(filter), isNotNull(refunds.cashSessionId)))
      .groupBy(refunds.cashSessionId);
    return rows.map((row) => ({
      key: row.key ?? '',
      amount: toInt(row.amount),
      count: toInt(row.count),
    }));
  }

  /** RPT-13: money taken and given back by the staff member who recorded it. */
  async byCashier(
    filter: ReportFilter,
  ): Promise<
    { userId: string; name: string | null; amount: number; count: number; refund: number }[]
  > {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const taken = await this.db
      .select({
        userId: payments.createdBy,
        name: users.fullName,
        amount: sql<string>`coalesce(sum(${payments.amount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .leftJoin(users, eq(users.id, payments.createdBy))
      .where(and(this.paymentsIn(filter), isNotNull(payments.createdBy)))
      .groupBy(payments.createdBy, users.fullName);
    const given = await this.db
      .select({
        userId: refunds.createdBy,
        name: users.fullName,
        amount: sql<string>`coalesce(sum(${refunds.amount}), 0)`,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .leftJoin(users, eq(users.id, refunds.createdBy))
      .where(and(this.refundsIn(filter), isNotNull(refunds.createdBy)))
      .groupBy(refunds.createdBy, users.fullName);
    const result = new Map<
      string,
      { userId: string; name: string | null; amount: number; count: number; refund: number }
    >();
    for (const row of taken) {
      const userId = row.userId ?? '';
      result.set(userId, {
        userId,
        name: row.name,
        amount: toInt(row.amount),
        count: toInt(row.count),
        refund: 0,
      });
    }
    for (const row of given) {
      const userId = row.userId ?? '';
      const entry = result.get(userId) ?? {
        userId,
        name: row.name,
        amount: 0,
        count: 0,
        refund: 0,
      };
      result.set(userId, { ...entry, refund: toInt(row.amount) });
    }
    return [...result.values()].sort((a, b) => b.amount - a.amount);
  }

  /** RPT-14, RPT-02: sold amount (after discounts) and orders by hour paid, branch time zone. */
  async byHour(filter: ReportFilter): Promise<{ hour: number; net: number; orderCount: number }[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const hour = sql<string>`extract(hour from ${orders.paidAt} at time zone ${branchSettings.timezone})`;
    const rows = await this.db
      .select({
        hour,
        orderCount: sql<string>`count(*)`,
        sold: sql<string>`coalesce(sum(${orders.itemsGross} - ${orders.itemDiscount} - ${orders.promotionDiscount} - ${orders.orderDiscountAmount}), 0)`,
      })
      .from(orders)
      .innerJoin(branchSettings, eq(branchSettings.branchId, orders.branchId))
      .where(this.paidOrders(filter))
      .groupBy(hour);
    return rows
      .map((row) => ({
        hour: toInt(row.hour),
        net: toInt(row.sold),
        orderCount: toInt(row.orderCount),
      }))
      .sort((a, b) => a.hour - b.hour);
  }

  /** RPT-14: sold amount and orders by ISO weekday of the revenue day (1 Monday … 7 Sunday). */
  async byWeekday(
    filter: ReportFilter,
  ): Promise<{ weekday: number; net: number; orderCount: number }[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const weekday = sql<string>`extract(isodow from ${orders.paidBusinessDate})`;
    const rows = await this.db
      .select({
        weekday,
        orderCount: sql<string>`count(*)`,
        sold: sql<string>`coalesce(sum(${orders.itemsGross} - ${orders.itemDiscount} - ${orders.promotionDiscount} - ${orders.orderDiscountAmount}), 0)`,
      })
      .from(orders)
      .where(this.paidOrders(filter))
      .groupBy(weekday);
    return rows.map((row) => ({
      weekday: toInt(row.weekday),
      net: toInt(row.sold),
      orderCount: toInt(row.orderCount),
    }));
  }

  /** Best sellers of the period by quantity (dashboard). */
  async topProducts(
    filter: ReportFilter,
    limit: number,
  ): Promise<{ productId: string; name: LocalizedText; quantity: number }[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const quantity = sql<string>`sum(${orderItems.quantity} - ${orderItems.refundedQuantity})`;
    const rows = await this.db
      .select({
        productId: orderItems.productId,
        name: sql<LocalizedText>`(array_agg(${orderItems.name} order by ${orderItems.createdAt} desc))[1]`,
        quantity,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(this.paidOrders(filter), sql`${orderItems.voidedAt} is null`))
      .groupBy(orderItems.productId)
      .orderBy(desc(quantity))
      .limit(limit);
    return rows.map((row) => ({ ...row, quantity: toInt(row.quantity) }));
  }

  /**
   * Lines voided after they reached the kitchen (RPT-31), counted on the order's business day
   * (a voided order has no revenue day): every `void_item` needs the line to be sent (POS-21).
   */
  async voidedAfterKitchenByBranch(filter: ReportFilter): Promise<Map<string, number>> {
    if (filter.branchIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ branchId: orders.branchId, count: sql<string>`count(*)` })
      .from(orderEvents)
      .innerJoin(orders, eq(orders.id, orderEvents.orderId))
      .where(
        and(
          inArray(orderEvents.branchId, [...filter.branchIds]),
          eq(orderEvents.type, 'void_item'),
          gte(orders.businessDate, filter.from),
          lte(orders.businessDate, filter.to),
          filter.orderType ? eq(orders.orderType, filter.orderType) : undefined,
        ),
      )
      .groupBy(orders.branchId);
    return new Map(rows.map((row) => [row.branchId, toInt(row.count)]));
  }
}

/** Puts refunds into the breakdown and derives net revenue and the average order. */
function withRefund(sums: OrderSums, refund: number): SalesBreakdown {
  const net = sums.gross - sums.discount - refund;
  return { ...sums, refund, net, averageOrder: average(net, sums.orderCount) };
}

/** Adds up breakdowns, for the total row of a comparison. */
export function addBreakdowns(list: readonly SalesBreakdown[]): SalesBreakdown {
  const keys = [
    'orderCount',
    'gross',
    'discount',
    'refund',
    'net',
    'serviceCharge',
    'surcharge',
    'tax',
    'rounding',
    'tip',
    'collected',
  ] as const;
  const total: SalesBreakdown = {
    orderCount: 0,
    guestCount: null,
    gross: 0,
    discount: 0,
    refund: 0,
    net: 0,
    serviceCharge: 0,
    surcharge: 0,
    tax: 0,
    rounding: 0,
    tip: 0,
    collected: 0,
    averageOrder: 0,
  };
  for (const entry of list) {
    for (const key of keys) {
      total[key] += entry[key];
    }
    if (entry.guestCount !== null) {
      total.guestCount = (total.guestCount ?? 0) + entry.guestCount;
    }
  }
  return { ...total, averageOrder: average(total.net, total.orderCount) };
}
