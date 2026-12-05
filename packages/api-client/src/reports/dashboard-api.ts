import { branchComparisonSchema, dashboardSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { BranchComparison, Dashboard, ReportScope } from '@fnb/contract';

/** Dashboard and branch comparison (RPT-01 → 04, CORE-04). */
export interface DashboardApi {
  dashboard(scope: ReportScope, signal?: AbortSignal): Promise<Dashboard>;
  branchComparison(date: string, signal?: AbortSignal): Promise<BranchComparison>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the dashboard calls to an HTTP client. */
export function createDashboardApi(http: HttpClient): DashboardApi {
  return {
    dashboard: (scope, signal) =>
      http.get(
        scope === 'all' ? '/reports/dashboard/all-branches' : '/reports/dashboard',
        dashboardSchema,
        withSignal(signal),
      ),
    branchComparison: (date, signal) =>
      http.get('/reports/branches', branchComparisonSchema, {
        query: { date },
        ...withSignal(signal),
      }),
  };
}
