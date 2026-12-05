import { z } from 'zod';

import { orderTypeSchema } from '../orders/order-lines.js';

/** Longest period of a sales report, in business days. */
export const MAX_REPORT_DAYS = 366;

/**
 * Which branches a report covers (CORE-04): the working branch (`X-Branch-Id`), or every branch
 * the caller reaches with the report's permission, which needs `report.all_branches`.
 */
export const reportScopeSchema = z.enum(['branch', 'all']);

/** Which branches a report covers. */
export type ReportScope = z.infer<typeof reportScopeSchema>;

/** Period of a report: business days of each branch, both included (17). */
export const reportPeriodQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  scope: reportScopeSchema.default('branch'),
  /** Only orders of this type (RPT-11 filter); every type when left out. */
  orderType: orderTypeSchema.optional(),
});

/** Period of a report. */
export type ReportPeriodQuery = z.infer<typeof reportPeriodQuerySchema>;

/** Input of a report period, before defaults apply. */
export type ReportPeriodInput = z.input<typeof reportPeriodQuerySchema>;

/** A branch a report covers. */
export const reportBranchSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
});

/** A branch a report covers. */
export type ReportBranch = z.infer<typeof reportBranchSchema>;

/** A staff member named in a report; `name` is null for an account that no longer exists. */
export const reportPersonSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
});

/** A staff member named in a report. */
export type ReportPerson = z.infer<typeof reportPersonSchema>;

/**
 * Number of business days from `from` to `to`, both included; 0 when `to` is before `from`.
 * Dates are `YYYY-MM-DD`, read as UTC calendar days.
 */
export function reportDayCount(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return 0;
  }
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Shifts a `YYYY-MM-DD` date by whole days (negative goes back). */
export function addDaysToDate(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return new Date(time + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The period just before a report period, of the same length (RPT-50 "so sánh với kỳ trước").
 */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const days = reportDayCount(from, to);
  return { from: addDaysToDate(from, -days), to: addDaysToDate(from, -1) };
}
