import { salesReportSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { SalesReport, SalesReportInput } from '@fnb/contract';

/** Filters of the revenue report as the app holds them (`compare` as a boolean). */
export type SalesReportParams = Omit<SalesReportInput, 'compare'> & { compare?: boolean };

/** Revenue reports (RPT-10 → 15). */
export interface SalesReportApi {
  sales(query: SalesReportParams, signal?: AbortSignal): Promise<SalesReport>;
}

/** Binds the revenue report call to an HTTP client. */
export function createSalesReportApi(http: HttpClient): SalesReportApi {
  return {
    sales: (query, signal) =>
      http.get('/reports/sales', salesReportSchema, {
        query: {
          from: query.from,
          to: query.to,
          scope: query.scope,
          orderType: query.orderType,
          groupBy: query.groupBy,
          compare: query.compare === true ? 'true' : undefined,
        },
        ...(signal ? { signal } : {}),
      }),
  };
}
