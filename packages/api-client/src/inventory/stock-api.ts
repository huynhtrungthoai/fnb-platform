import {
  branchMinStockSchema,
  refundStockStateSchema,
  saleCostSchema,
  stockCardSchema,
  stockRowSchema,
  stockValueSchema,
} from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  BranchMinStock,
  CreateRefundStockReturnInput,
  RefundStockState,
  SaleCost,
  SetBranchMinStock,
  StockCard,
  StockCardQuery,
  StockQuery,
  StockRow,
  StockValue,
} from '@fnb/contract';

/** Stock on hand, stock value, stock cards, refund returns and sale costs (INV-31, 34, 42 → 44). */
export interface StockApi {
  /** Every ingredient with its stock at the branches the caller sees. */
  levels(query: Partial<StockQuery>, signal?: AbortSignal): Promise<StockRow[]>;
  /** Stock value of the working branch (`inventory.view_cost`). */
  value(signal?: AbortSignal): Promise<StockValue>;
  /** Movements of an ingredient at the working branch with a running balance. */
  card(query: StockCardQuery, signal?: AbortSignal): Promise<StockCard>;
  /** Stock state of each refund of an order (D-59). */
  refundReturns(orderId: string, signal?: AbortSignal): Promise<RefundStockState[]>;
  /** Gives one refund back to stock, once (`inventory.adjust`). */
  returnRefund(input: CreateRefundStockReturnInput): Promise<RefundStockState>;
  /** Cost of goods of a paid order (`inventory.view_cost`). */
  saleCost(orderId: string, signal?: AbortSignal): Promise<SaleCost>;
  /** Sets the working branch's own minimum of an ingredient; null goes back to the default. */
  setMinStock(input: SetBranchMinStock): Promise<BranchMinStock>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the stock calls to an HTTP client. */
export function createStockApi(http: HttpClient): StockApi {
  return {
    levels: (query, signal) =>
      http.get('/inventory/stock', stockRowSchema.array(), {
        query: { groupId: query.groupId, alertsOnly: query.alertsOnly, branchId: query.branchId },
        ...withSignal(signal),
      }),
    value: (signal) => http.get('/inventory/stock/value', stockValueSchema, withSignal(signal)),
    card: (query, signal) =>
      http.get('/inventory/stock-card', stockCardSchema, {
        query: {
          ingredientId: query.ingredientId,
          from: query.from,
          to: query.to,
          groupSales: query.groupSales,
        },
        ...withSignal(signal),
      }),
    refundReturns: (orderId, signal) =>
      http.get('/inventory/refund-returns', refundStockStateSchema.array(), {
        query: { orderId },
        ...withSignal(signal),
      }),
    returnRefund: (input) =>
      http.post('/inventory/refund-returns', refundStockStateSchema, { body: input }),
    saleCost: (orderId, signal) =>
      http.get(
        `/inventory/sale-costs/${encodeURIComponent(orderId)}`,
        saleCostSchema,
        withSignal(signal),
      ),
    setMinStock: (input) =>
      http.put('/inventory/stock/min-stock', branchMinStockSchema, { body: input }),
  };
}
