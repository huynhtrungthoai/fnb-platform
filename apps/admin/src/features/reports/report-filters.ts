import type { OrderType, ReportScope, SalesGroupBy } from '@fnb/contract';

/** Tabs of the report screen. */
export const REPORT_TABS = ['sales', 'products', 'control', 'inventory'] as const;

/** A tab of the report screen. */
export type ReportTab = (typeof REPORT_TABS)[number];

/** What the report screen shows, kept in the URL (RPT-50). */
export interface ReportFilters {
  tab: ReportTab;
  from: string;
  to: string;
  /** Compare with the previous period of the same length. */
  compare: boolean;
  /** Empty: every order type. */
  orderType: OrderType | '';
  scope: ReportScope;
  groupBy: SalesGroupBy;
}

/** The period filter sent to the report endpoints. */
export function periodQuery(filters: ReportFilters) {
  return {
    from: filters.from,
    to: filters.to,
    scope: filters.scope,
    ...(filters.orderType ? { orderType: filters.orderType } : {}),
  };
}
