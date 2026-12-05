import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { InventoryReportQuery } from '@fnb/contract';

/** INV-45 stock movement report of the working branch; `query` null waits. */
export function useStockMovementReport(query: InventoryReportQuery | null) {
  const { inventoryReports } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.movementReport(query),
    queryFn: query ? ({ signal }) => inventoryReports.stockMovements(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}

/** INV-46 consumption variance report of the working branch; `query` null waits. */
export function useConsumptionVarianceReport(query: InventoryReportQuery | null) {
  const { inventoryReports } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.varianceReport(query),
    queryFn: query
      ? ({ signal }) => inventoryReports.consumptionVariance(query, signal)
      : skipToken,
    placeholderData: keepPreviousData,
  });
}
