import { orderSchema, orderSummarySchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { Order, OrderListQuery, OrderSummary, Page } from '@fnb/contract';

/** Reading orders of the working branch (POS-40, 41). POS writes go through `/sync/push`. */
export interface OrdersApi {
  list(query?: Partial<OrderListQuery>, signal?: AbortSignal): Promise<Page<OrderSummary>>;
  get(id: string, signal?: AbortSignal): Promise<Order>;
}

/** Binds the order reads to an HTTP client. */
export function createOrdersApi(http: HttpClient): OrdersApi {
  return {
    list: (query, signal) =>
      http.getPage('/orders', orderSummarySchema, {
        query: { ...query },
        ...(signal ? { signal } : {}),
      }),
    get: (id, signal) =>
      http.get(`/orders/${encodeURIComponent(id)}`, orderSchema, signal ? { signal } : {}),
  };
}
