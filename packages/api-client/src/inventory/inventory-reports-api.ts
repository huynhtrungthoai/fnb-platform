import { consumptionVarianceSchema, stockMovementReportSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { ConsumptionVariance, InventoryReportQuery, StockMovementReport } from '@fnb/contract';

/** Inventory reports of the working branch (INV-45, 46). */
export interface InventoryReportsApi {
  /** Opening, in, out and closing stock per ingredient over business days. */
  stockMovements(query: InventoryReportQuery, signal?: AbortSignal): Promise<StockMovementReport>;
  /** Consumption by recipe against what the stock counts show. */
  consumptionVariance(
    query: InventoryReportQuery,
    signal?: AbortSignal,
  ): Promise<ConsumptionVariance>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});
const toQuery = (query: InventoryReportQuery) => ({
  from: query.from,
  to: query.to,
  groupId: query.groupId,
});

/** Binds the inventory report calls to an HTTP client. */
export function createInventoryReportsApi(http: HttpClient): InventoryReportsApi {
  return {
    stockMovements: (query, signal) =>
      http.get('/inventory/reports/stock-movements', stockMovementReportSchema, {
        query: toQuery(query),
        ...withSignal(signal),
      }),
    consumptionVariance: (query, signal) =>
      http.get('/inventory/reports/consumption-variance', consumptionVarianceSchema, {
        query: toQuery(query),
        ...withSignal(signal),
      }),
  };
}
