import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { ReportPeriodInput } from '@fnb/contract';

/** RPT-20 → 23 over a period; `query` null waits. */
export function useProductReport(query: ReportPeriodInput | null) {
  const { reports } = useApi();
  return useQuery({
    queryKey: queryKeys.reports.products(query),
    queryFn: query ? ({ signal }) => reports.products(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}

/** RPT-23 margins over a period, for `report.view_cost`; `query` null waits. */
export function useProductMargins(query: ReportPeriodInput | null) {
  const { reports } = useApi();
  return useQuery({
    queryKey: queryKeys.reports.margins(query),
    queryFn: query ? ({ signal }) => reports.productMargins(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}
