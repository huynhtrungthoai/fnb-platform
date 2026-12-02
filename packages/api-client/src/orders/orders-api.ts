import {
  orderDaySummarySchema,
  orderEventSchema,
  orderListItemSchema,
  orderReasonSchema,
  orderSchema,
  paymentSchema,
  refundSchema,
} from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  Order,
  OrderDaySummary,
  OrderEvent,
  OrderListItem,
  OrderListQuery,
  OrderReason,
  Page,
  Payment,
  ReasonKind,
  Refund,
} from '@fnb/contract';

/** Reading orders of the working branch (POS-40, 41). POS writes go through `/sync/push`. */
export interface OrdersApi {
  list(query?: Partial<OrderListQuery>, signal?: AbortSignal): Promise<Page<OrderListItem>>;
  get(id: string, signal?: AbortSignal): Promise<Order>;
  /** Key figures of one business day (Admin BH1). */
  daySummary(businessDate: string, signal?: AbortSignal): Promise<OrderDaySummary>;
  /** History of one order, oldest first (Admin BH2). */
  events(id: string, signal?: AbortSignal): Promise<OrderEvent[]>;
  /** Payments taken on one order (PAY-03). */
  payments(id: string, signal?: AbortSignal): Promise<Payment[]>;
  /** Refunds given on one order (PAY-20, 22). */
  refunds(id: string, signal?: AbortSignal): Promise<Refund[]>;
  /** Reasons offered at the working branch (POS-24). */
  reasons(kind?: ReasonKind, signal?: AbortSignal): Promise<OrderReason[]>;
}

/** Binds the order reads to an HTTP client. */
export function createOrdersApi(http: HttpClient): OrdersApi {
  const withSignal = (signal: AbortSignal | undefined) => (signal ? { signal } : {});
  return {
    list: (query, signal) =>
      http.getPage('/orders', orderListItemSchema, {
        query: { ...query },
        ...withSignal(signal),
      }),
    get: (id, signal) =>
      http.get(`/orders/${encodeURIComponent(id)}`, orderSchema, withSignal(signal)),
    daySummary: (businessDate, signal) =>
      http.get('/orders/day-summary', orderDaySummarySchema, {
        query: { businessDate },
        ...withSignal(signal),
      }),
    events: (id, signal) =>
      http.get(
        `/orders/${encodeURIComponent(id)}/events`,
        orderEventSchema.array(),
        withSignal(signal),
      ),
    payments: (id, signal) =>
      http.get(
        `/orders/${encodeURIComponent(id)}/payments`,
        paymentSchema.array(),
        withSignal(signal),
      ),
    refunds: (id, signal) =>
      http.get(
        `/orders/${encodeURIComponent(id)}/refunds`,
        refundSchema.array(),
        withSignal(signal),
      ),
    reasons: (kind, signal) =>
      http.get('/order-reasons', orderReasonSchema.array(), {
        query: kind ? { kind } : {},
        ...withSignal(signal),
      }),
  };
}
