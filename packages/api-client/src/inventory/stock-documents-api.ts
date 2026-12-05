import {
  goodsReceiptSchema,
  stockCountListItemSchema,
  stockCountSchema,
  stockDocumentSchema,
  stockIssueSchema,
} from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CloseStockCount,
  CompleteGoodsReceipt,
  CreateGoodsReceiptInput,
  CreateStockAdjustmentInput,
  CreateStockCountInput,
  CreateStockIssueInput,
  GoodsReceipt,
  Page,
  RecordStockCounts,
  ReverseStockDocument,
  StockCount,
  StockCountListItem,
  StockCountListQuery,
  StockDocument,
  StockDocumentListQuery,
  StockIssue,
  SupplierPaymentInput,
  UpdateGoodsReceipt,
} from '@fnb/contract';

/** Goods receipts, write-offs, adjustments, the document list and stock counts (INV-20 → 25, 40, 41). */
export interface StockDocumentsApi {
  /** Stock documents of the working branch, newest first. */
  list(query: Partial<StockDocumentListQuery>, signal?: AbortSignal): Promise<Page<StockDocument>>;
  receipt(id: string, signal?: AbortSignal): Promise<GoodsReceipt>;
  /** A draft; the client makes the id, so a retry returns the same receipt. */
  createReceipt(input: CreateGoodsReceiptInput): Promise<GoodsReceipt>;
  /** Edits a draft; `lines`, when sent, replaces every line. */
  updateReceipt(id: string, input: UpdateGoodsReceipt): Promise<GoodsReceipt>;
  /** Soft-deletes a draft; its number is not used again. */
  removeReceipt(id: string): Promise<void>;
  /** Books the receipt into the stock, and pays now when `payment` is given. */
  completeReceipt(id: string, input: CompleteGoodsReceipt): Promise<GoodsReceipt>;
  /** Pays a completed, unpaid receipt from a fund. */
  payReceipt(id: string, input: SupplierPaymentInput): Promise<GoodsReceipt>;
  reverseReceipt(id: string, input: ReverseStockDocument): Promise<GoodsReceipt>;
  issue(id: string, signal?: AbortSignal): Promise<StockIssue>;
  /** Writes stock off now, at the average cost. */
  createIssue(input: CreateStockIssueInput): Promise<StockIssue>;
  reverseIssue(id: string, input: ReverseStockDocument): Promise<StockIssue>;
  adjustment(id: string, signal?: AbortSignal): Promise<StockIssue>;
  /** Adjusts stock now by signed quantities. */
  createAdjustment(input: CreateStockAdjustmentInput): Promise<StockIssue>;
  reverseAdjustment(id: string, input: ReverseStockDocument): Promise<StockIssue>;
  counts(
    query: Partial<StockCountListQuery>,
    signal?: AbortSignal,
  ): Promise<Page<StockCountListItem>>;
  count(id: string, signal?: AbortSignal): Promise<StockCount>;
  createCount(input: CreateStockCountInput): Promise<StockCount>;
  /** Records counted quantities; null clears a count. */
  recordCounts(id: string, input: RecordStockCounts): Promise<StockCount>;
  /** Closes the count into one adjustment of the differences. */
  closeCount(id: string, input: CloseStockCount): Promise<StockCount>;
  cancelCount(id: string): Promise<StockCount>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the stock document calls to an HTTP client. */
export function createStockDocumentsApi(http: HttpClient): StockDocumentsApi {
  const receipt = (id: string) => `/inventory/goods-receipts/${encodeURIComponent(id)}`;
  const issue = (id: string) => `/inventory/stock-issues/${encodeURIComponent(id)}`;
  const adjustment = (id: string) => `/inventory/stock-adjustments/${encodeURIComponent(id)}`;
  const count = (id: string) => `/inventory/stock-counts/${encodeURIComponent(id)}`;
  return {
    list: (query, signal) =>
      http.getPage('/inventory/documents', stockDocumentSchema, {
        query: {
          page: query.page,
          pageSize: query.pageSize,
          type: query.type,
          status: query.status,
          unpaidOnly: query.unpaidOnly,
          from: query.from,
          to: query.to,
        },
        ...withSignal(signal),
      }),
    receipt: (id, signal) => http.get(receipt(id), goodsReceiptSchema, withSignal(signal)),
    createReceipt: (input) =>
      http.post('/inventory/goods-receipts', goodsReceiptSchema, { body: input }),
    updateReceipt: (id, input) => http.patch(receipt(id), goodsReceiptSchema, { body: input }),
    removeReceipt: async (id) => {
      await http.delete(receipt(id), emptySchema);
    },
    completeReceipt: (id, input) =>
      http.post(`${receipt(id)}/complete`, goodsReceiptSchema, { body: input }),
    payReceipt: (id, input) => http.post(`${receipt(id)}/pay`, goodsReceiptSchema, { body: input }),
    reverseReceipt: (id, input) =>
      http.post(`${receipt(id)}/reverse`, goodsReceiptSchema, { body: input }),
    issue: (id, signal) => http.get(issue(id), stockIssueSchema, withSignal(signal)),
    createIssue: (input) => http.post('/inventory/stock-issues', stockIssueSchema, { body: input }),
    reverseIssue: (id, input) =>
      http.post(`${issue(id)}/reverse`, stockIssueSchema, { body: input }),
    adjustment: (id, signal) => http.get(adjustment(id), stockIssueSchema, withSignal(signal)),
    createAdjustment: (input) =>
      http.post('/inventory/stock-adjustments', stockIssueSchema, { body: input }),
    reverseAdjustment: (id, input) =>
      http.post(`${adjustment(id)}/reverse`, stockIssueSchema, { body: input }),
    counts: (query, signal) =>
      http.getPage('/inventory/stock-counts', stockCountListItemSchema, {
        query: { page: query.page, pageSize: query.pageSize, status: query.status },
        ...withSignal(signal),
      }),
    count: (id, signal) => http.get(count(id), stockCountSchema, withSignal(signal)),
    createCount: (input) => http.post('/inventory/stock-counts', stockCountSchema, { body: input }),
    recordCounts: (id, input) =>
      http.post(`${count(id)}/counts`, stockCountSchema, { body: input }),
    closeCount: (id, input) => http.post(`${count(id)}/close`, stockCountSchema, { body: input }),
    cancelCount: (id) => http.post(`${count(id)}/cancel`, stockCountSchema),
  };
}
