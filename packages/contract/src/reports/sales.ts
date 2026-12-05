import { z } from 'zod';

import { orderTypeSchema } from '../orders/order-lines.js';
import { paymentMethodSchema } from '../payments.js';
import { reportBranchSchema, reportPeriodQuerySchema, reportPersonSchema } from './common.js';

/**
 * RPT-15: how revenue breaks down over a period. Orders count on the business day of the payment
 * that settled them (`paid_business_date`); refunds on the business day they were given (17).
 * Net revenue = gross − discounts − refunds. VAT, service charge, surcharges and cash rounding
 * are kept apart; tips are shown apart and are not revenue.
 */
export const salesBreakdownSchema = z.object({
  /** Paid orders of the period. */
  orderCount: z.number().int(),
  /** Guests typed on those orders; null when no order had a guest count. */
  guestCount: z.number().int().nullable(),
  /** Lines and options at their sale price, before any discount. */
  gross: z.number().int(),
  /** Line, order and promotion discounts. */
  discount: z.number().int(),
  /** Money given back in the period. */
  refund: z.number().int(),
  /** gross − discount − refund. */
  net: z.number().int(),
  serviceCharge: z.number().int(),
  surcharge: z.number().int(),
  /** VAT of the orders; 0 while VAT is off (D-28). */
  tax: z.number().int(),
  /** Cash rounding of the payments (POS-15). */
  rounding: z.number().int(),
  /** Tips, outside revenue. */
  tip: z.number().int(),
  /** What the customers paid for the orders (their totals). */
  collected: z.number().int(),
  /** net / orderCount, rounded; 0 without orders. */
  averageOrder: z.number().int(),
});

/** RPT-15 breakdown. */
export type SalesBreakdown = z.infer<typeof salesBreakdownSchema>;

/** Granularity of the revenue series (RPT-10). */
export const salesGroupBySchema = z.enum(['day', 'week', 'month']);

/** Granularity of the revenue series. */
export type SalesGroupBy = z.infer<typeof salesGroupBySchema>;

/** One point of the revenue series: `period` is the first business day it covers. */
export const salesPointSchema = z.object({
  period: z.iso.date(),
  net: z.number().int(),
  orderCount: z.number().int(),
});

/** One point of the revenue series. */
export type SalesPoint = z.infer<typeof salesPointSchema>;

/** RPT-10 by branch. */
export const salesByBranchSchema = z.object({
  branch: reportBranchSchema,
  net: z.number().int(),
  orderCount: z.number().int(),
  averageOrder: z.number().int(),
});

/** RPT-10 by branch. */
export type SalesByBranch = z.infer<typeof salesByBranchSchema>;

/** RPT-11: by order type. Every sale comes from the POS in phase 1 (channel `pos`). */
export const salesByOrderTypeSchema = z.object({
  orderType: orderTypeSchema,
  net: z.number().int(),
  orderCount: z.number().int(),
});

/** RPT-11 row. */
export type SalesByOrderType = z.infer<typeof salesByOrderTypeSchema>;

/**
 * RPT-12: money taken by payment method on its own business day, and given back by method.
 * `amount` excludes tips and rounding.
 */
export const salesByPaymentMethodSchema = z.object({
  method: paymentMethodSchema,
  amount: z.number().int(),
  paymentCount: z.number().int(),
  refund: z.number().int(),
  /** amount − refund. */
  net: z.number().int(),
});

/** RPT-12 row. */
export type SalesByPaymentMethod = z.infer<typeof salesByPaymentMethodSchema>;

/** RPT-13: money taken in one cashier session. */
export const salesBySessionSchema = z.object({
  sessionId: z.uuid(),
  code: z.string(),
  branch: reportBranchSchema,
  openedBy: reportPersonSchema,
  openedAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  businessDate: z.iso.date(),
  amount: z.number().int(),
  paymentCount: z.number().int(),
  refund: z.number().int(),
});

/** RPT-13 session row. */
export type SalesBySession = z.infer<typeof salesBySessionSchema>;

/** RPT-13: money taken by each cashier (who recorded the payment). */
export const salesByCashierSchema = z.object({
  cashier: reportPersonSchema,
  amount: z.number().int(),
  paymentCount: z.number().int(),
  refund: z.number().int(),
});

/** RPT-13 cashier row. */
export type SalesByCashier = z.infer<typeof salesByCashierSchema>;

/** RPT-14: revenue by hour of the day (branch time zone, when the order was paid). */
export const salesByHourSchema = z.object({
  hour: z.number().int().min(0).max(23),
  net: z.number().int(),
  orderCount: z.number().int(),
  /** net / days of the period, rounded. */
  averageNet: z.number().int(),
});

/** RPT-14 hour row. */
export type SalesByHour = z.infer<typeof salesByHourSchema>;

/** RPT-14: revenue by day of the week, ISO numbering (1 Monday … 7 Sunday). */
export const salesByWeekdaySchema = z.object({
  weekday: z.number().int().min(1).max(7),
  net: z.number().int(),
  orderCount: z.number().int(),
  /** Business days of this weekday in the period. */
  dayCount: z.number().int(),
  /** net / dayCount, rounded; 0 without such a day. */
  averageNet: z.number().int(),
});

/** RPT-14 weekday row. */
export type SalesByWeekday = z.infer<typeof salesByWeekdaySchema>;

/** Query of `GET /reports/sales`. */
export const salesReportQuerySchema = reportPeriodQuerySchema.extend({
  groupBy: salesGroupBySchema.default('day'),
  /** Adds the breakdown of the previous period of the same length (RPT-50). */
  compare: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

/** Query of `GET /reports/sales`. */
export type SalesReportQuery = z.infer<typeof salesReportQuerySchema>;

/** Query of `GET /reports/sales`, before defaults apply. */
export type SalesReportInput = z.input<typeof salesReportQuerySchema>;

/** The revenue report (RPT-10 → 15) of a period. */
export const salesReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  branches: z.array(reportBranchSchema),
  summary: salesBreakdownSchema,
  /** Same breakdown over the previous period; null unless asked. */
  previous: salesBreakdownSchema.nullable(),
  series: z.array(salesPointSchema),
  byBranch: z.array(salesByBranchSchema),
  byOrderType: z.array(salesByOrderTypeSchema),
  byPaymentMethod: z.array(salesByPaymentMethodSchema),
  bySession: z.array(salesBySessionSchema),
  byCashier: z.array(salesByCashierSchema),
  byHour: z.array(salesByHourSchema),
  byWeekday: z.array(salesByWeekdaySchema),
});

/** The revenue report. */
export type SalesReport = z.infer<typeof salesReportSchema>;
