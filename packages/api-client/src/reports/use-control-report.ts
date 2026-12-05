import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { ReportPeriodInput } from '@fnb/contract';

/** RPT-30 → 34 over a period; `query` null waits. */
export function useControlReport(query: ReportPeriodInput | null) {
  const { reports } = useApi();
  return useQuery({
    queryKey: queryKeys.reports.control(query),
    queryFn: query ? ({ signal }) => reports.control(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}
