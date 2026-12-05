import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { SalesReportParams } from './sales-report-api';

/** RPT-10 → 15 over a period; `query` null waits. */
export function useSalesReport(query: SalesReportParams | null) {
  const { reports } = useApi();
  return useQuery({
    queryKey: queryKeys.reports.sales(query),
    queryFn: query ? ({ signal }) => reports.sales(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}
