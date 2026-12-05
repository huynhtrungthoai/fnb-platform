import { productMarginReportSchema, productReportSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { ProductMarginReport, ProductReport, ReportPeriodInput } from '@fnb/contract';

/** Product reports (RPT-20 → 23). */
export interface ProductReportApi {
  products(query: ReportPeriodInput, signal?: AbortSignal): Promise<ProductReport>;
  /** RPT-23 margins; needs `report.view_cost`. */
  productMargins(query: ReportPeriodInput, signal?: AbortSignal): Promise<ProductMarginReport>;
}

const toQuery = (query: ReportPeriodInput) => ({
  from: query.from,
  to: query.to,
  scope: query.scope,
  orderType: query.orderType,
});

/** Binds the product report call to an HTTP client. */
export function createProductReportApi(http: HttpClient): ProductReportApi {
  return {
    products: (query, signal) =>
      http.get('/reports/products', productReportSchema, {
        query: toQuery(query),
        ...(signal ? { signal } : {}),
      }),
    productMargins: (query, signal) =>
      http.get('/reports/products/margins', productMarginReportSchema, {
        query: toQuery(query),
        ...(signal ? { signal } : {}),
      }),
  };
}
