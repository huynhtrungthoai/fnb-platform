import { controlReportSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { ControlReport, ReportPeriodInput } from '@fnb/contract';

/** Control reports (RPT-30 → 34). */
export interface ControlReportApi {
  control(query: ReportPeriodInput, signal?: AbortSignal): Promise<ControlReport>;
}

/** Binds the control report call to an HTTP client. */
export function createControlReportApi(http: HttpClient): ControlReportApi {
  return {
    control: (query, signal) =>
      http.get('/reports/control', controlReportSchema, {
        query: { from: query.from, to: query.to, scope: query.scope, orderType: query.orderType },
        ...(signal ? { signal } : {}),
      }),
  };
}
