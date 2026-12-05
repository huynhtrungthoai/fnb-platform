import { addDaysToDate } from '@fnb/contract';

import { businessDateDaysAgo } from './date-input';

/** Shortcut periods of the report filter (RPT-50), by business day. */
export type ReportPeriodKey = 'today' | 'last7' | 'thisMonth' | 'lastMonth';

/** A shortcut period. */
export interface ReportPeriod {
  key: ReportPeriodKey;
  from: string;
  to: string;
}

/** The first day of the month of a `YYYY-MM-DD` date. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Today, the last 7 days, this month so far and last month, from today's business day. */
export function reportPeriods(now: Date = new Date()): ReportPeriod[] {
  const today = businessDateDaysAgo(0, now);
  const thisMonth = monthStart(today);
  const lastMonthEnd = addDaysToDate(thisMonth, -1);
  return [
    { key: 'today', from: today, to: today },
    { key: 'last7', from: addDaysToDate(today, -6), to: today },
    { key: 'thisMonth', from: thisMonth, to: today },
    { key: 'lastMonth', from: monthStart(lastMonthEnd), to: lastMonthEnd },
  ];
}
