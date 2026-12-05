import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { ReportScope } from '@fnb/contract';

/** Dashboard refreshes every minute while open: it shows "today so far". */
const DASHBOARD_REFRESH_MS = 60_000;

/** RPT-01 → 04 of the working branch or of every branch; `scope` null waits. */
export function useDashboard(scope: ReportScope | null) {
  const { reports } = useApi();
  return useQuery({
    queryKey: queryKeys.reports.dashboard(scope),
    queryFn: scope ? ({ signal }) => reports.dashboard(scope, signal) : skipToken,
    refetchInterval: DASHBOARD_REFRESH_MS,
    placeholderData: keepPreviousData,
  });
}

/** RPT-03 comparison of branches on one business day; `date` null waits. */
export function useBranchComparison(date: string | null) {
  const { reports } = useApi();
  return useQuery({
    queryKey: queryKeys.reports.branches(date),
    queryFn: date ? ({ signal }) => reports.branchComparison(date, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}
