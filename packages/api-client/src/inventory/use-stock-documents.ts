import { keepPreviousData, skipToken, useMutation, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';
import { useInvalidateInventory } from './use-ingredients';

import type {
  CloseStockCount,
  CompleteGoodsReceipt,
  CreateGoodsReceiptInput,
  CreateStockAdjustmentInput,
  CreateStockCountInput,
  CreateStockIssueInput,
  RecordStockCounts,
  ReverseStockDocument,
  StockCountListQuery,
  StockDocumentListQuery,
  SupplierPaymentInput,
  UpdateGoodsReceipt,
} from '@fnb/contract';

/** Stock documents of the working branch, newest first. */
export function useStockDocuments(query: Partial<StockDocumentListQuery>) {
  const { stockDocuments } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.documents(query),
    queryFn: ({ signal }) => stockDocuments.list(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** One goods receipt; `id` null waits. */
export function useGoodsReceipt(id: string | null) {
  const { stockDocuments } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.receipt(id ?? ''),
    queryFn: id ? ({ signal }) => stockDocuments.receipt(id, signal) : skipToken,
  });
}

/** One write-off (`kind: 'issue'`) or adjustment; `id` null waits. */
export function useStockIssue(kind: 'issue' | 'adjustment', id: string | null) {
  const { stockDocuments } = useApi();
  return useQuery({
    queryKey:
      kind === 'issue'
        ? queryKeys.inventory.issue(id ?? '')
        : queryKeys.inventory.adjustment(id ?? ''),
    queryFn: id
      ? ({ signal }) =>
          kind === 'issue'
            ? stockDocuments.issue(id, signal)
            : stockDocuments.adjustment(id, signal)
      : skipToken,
  });
}

/** Stock counts of the working branch, newest first. */
export function useStockCounts(query: Partial<StockCountListQuery>) {
  const { stockDocuments } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.counts(query),
    queryFn: ({ signal }) => stockDocuments.counts(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** One stock count with its lines; `id` null waits. */
export function useStockCount(id: string | null) {
  const { stockDocuments } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.count(id ?? ''),
    queryFn: id ? ({ signal }) => stockDocuments.count(id, signal) : skipToken,
  });
}

/** Creates a draft goods receipt. */
export function useCreateGoodsReceipt() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateGoodsReceiptInput) => stockDocuments.createReceipt(input),
    onSuccess: invalidate,
  });
}

/** Edits a draft goods receipt. */
export function useUpdateGoodsReceipt() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateGoodsReceipt }) =>
      stockDocuments.updateReceipt(id, input),
    onSuccess: invalidate,
  });
}

/** Deletes a draft goods receipt. */
export function useDeleteGoodsReceipt() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: string) => stockDocuments.removeReceipt(id),
    onSuccess: invalidate,
  });
}

/** Books a goods receipt, paying now or later (INV-21, 22). */
export function useCompleteGoodsReceipt() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CompleteGoodsReceipt }) =>
      stockDocuments.completeReceipt(id, input),
    onSuccess: invalidate,
  });
}

/** Pays the supplier of a completed receipt (INV-22). */
export function usePayGoodsReceipt() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SupplierPaymentInput }) =>
      stockDocuments.payReceipt(id, input),
    onSuccess: invalidate,
  });
}

/** Reverses a completed goods receipt, write-off or adjustment (INV-25). */
export function useReverseStockDocument() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({
      type,
      id,
      input,
    }: {
      type: 'goods_receipt' | 'issue' | 'adjustment';
      id: string;
      input: ReverseStockDocument;
    }): Promise<{ id: string; code: string }> =>
      type === 'goods_receipt'
        ? stockDocuments.reverseReceipt(id, input)
        : type === 'issue'
          ? stockDocuments.reverseIssue(id, input)
          : stockDocuments.reverseAdjustment(id, input),
    onSuccess: invalidate,
  });
}

/** Writes stock off (INV-23). */
export function useCreateStockIssue() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateStockIssueInput) => stockDocuments.createIssue(input),
    onSuccess: invalidate,
  });
}

/** Adjusts stock (INV-24). */
export function useCreateStockAdjustment() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateStockAdjustmentInput) => stockDocuments.createAdjustment(input),
    onSuccess: invalidate,
  });
}

/** Starts a stock count (INV-40). */
export function useCreateStockCount() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateStockCountInput) => stockDocuments.createCount(input),
    onSuccess: invalidate,
  });
}

/** Records counted quantities of a stock count. */
export function useRecordStockCounts() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RecordStockCounts }) =>
      stockDocuments.recordCounts(id, input),
    onSuccess: invalidate,
  });
}

/** Closes a stock count into one adjustment (INV-41). */
export function useCloseStockCount() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CloseStockCount }) =>
      stockDocuments.closeCount(id, input),
    onSuccess: invalidate,
  });
}

/** Cancels an open stock count. */
export function useCancelStockCount() {
  const { stockDocuments } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: string) => stockDocuments.cancelCount(id),
    onSuccess: invalidate,
  });
}
