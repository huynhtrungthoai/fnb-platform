import { MAX_REPORT_DAYS, reportDayCount } from '@fnb/contract';

import { AppError } from '../../common/errors/app-error.js';

import type { OrderType } from '@fnb/contract';

/** What every report query filters on: branches, business days (both included), order type. */
export interface ReportFilter {
  branchIds: readonly string[];
  from: string;
  to: string;
  orderType?: OrderType | undefined;
}

/** `400 VALIDATION_FAILED` for a period that ends before it starts or is too long. */
export function assertReportPeriod(from: string, to: string, maxDays = MAX_REPORT_DAYS): void {
  if (from > to) {
    throw new AppError('VALIDATION_FAILED', 'from is after to', {
      issues: [{ path: 'from', rule: 'after_to' }],
    });
  }
  if (reportDayCount(from, to) > maxDays) {
    throw new AppError('VALIDATION_FAILED', 'period too long', {
      issues: [{ path: 'to', rule: 'too_long' }],
    });
  }
}

/** A sum or count read from PostgreSQL (bigint and numeric arrive as strings). */
export const toInt = (value: string | number | null | undefined): number =>
  Math.round(Number(value ?? 0));

/** A sum that stays null when every value was null (guest counts). */
export const toNullableInt = (value: string | number | null | undefined): number | null =>
  value === null || value === undefined ? null : Math.round(Number(value));

/** Whole-VND average, 0 when there is nothing to divide by. */
export const average = (total: number, count: number): number =>
  count > 0 ? Math.round(total / count) : 0;
