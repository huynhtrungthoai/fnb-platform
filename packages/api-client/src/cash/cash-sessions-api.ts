import { cashSessionReportSchema, currentCashSessionSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { CashSessionReport } from '@fnb/contract';

/** Reading cashier sessions (CASH-03, 07). POS opens and closes them through `/sync/push`. */
export interface CashSessionsApi {
  /** The device's open session with its figures, or null. */
  current(signal?: AbortSignal): Promise<CashSessionReport | null>;
  /** The report of one session; needs `cash.view_expected`. */
  report(id: string, signal?: AbortSignal): Promise<CashSessionReport>;
}

/** Binds the cashier session reads to an HTTP client. */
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
  };
}
