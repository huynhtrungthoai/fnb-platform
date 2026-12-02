import {
  cashSessionListItemSchema,
  cashSessionReportSchema,
  currentCashSessionSchema,
} from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  ApproveCashSession,
  CashSessionListItem,
  CashSessionListQuery,
  CashSessionReport,
  Page,
} from '@fnb/contract';

/** Cashier sessions (CASH-03, 07, 09). POS opens and closes them through `/sync/push`. */
export interface CashSessionsApi {
  /** The device's open session with its figures, or null. */
  current(signal?: AbortSignal): Promise<CashSessionReport | null>;
  /** The report of one session; needs `cash.view_expected`. */
  report(id: string, signal?: AbortSignal): Promise<CashSessionReport>;
  /** Sessions of the working branch; needs `cash.approve_session`. */
  list(
    query?: Partial<CashSessionListQuery>,
    signal?: AbortSignal,
  ): Promise<Page<CashSessionListItem>>;
  /** Approves a closed session and locks it (CASH-09). */
  approve(id: string, input: ApproveCashSession): Promise<CashSessionReport>;
}

/** Binds the cashier session calls to an HTTP client. */
export function createCashSessionsApi(http: HttpClient): CashSessionsApi {
  return {
    current: (signal) =>
      http.get('/cash-sessions/current', currentCashSessionSchema, signal ? { signal } : {}),
    report: (id, signal) =>
      http.get(
        `/cash-sessions/${encodeURIComponent(id)}`,
        cashSessionReportSchema,
        signal ? { signal } : {},
      ),
    list: (query, signal) =>
      http.getPage('/cash-sessions', cashSessionListItemSchema, {
        query: { ...query },
        ...(signal ? { signal } : {}),
      }),
    approve: (id, input) =>
      http.post(`/cash-sessions/${encodeURIComponent(id)}/approve`, cashSessionReportSchema, {
        body: input,
      }),
  };
}
