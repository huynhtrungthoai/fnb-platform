import { keepPreviousData, skipToken, useMutation, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';
import { useInvalidateInventory } from './use-ingredients';

import type {
  CreateRefundStockReturnInput,
  SetBranchMinStock,
  StockCardQuery,
  StockQuery,
} from '@fnb/contract';

/** Stock of every ingredient at the branches the caller sees (INV-42, 44). */
export function useStockLevels(
  query: Partial<StockQuery> = {},
  options: { enabled?: boolean } = {},
) {
  const { stock } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.stock(query),
    queryFn: ({ signal }) => stock.levels(query, signal),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

/** Stock value of the working branch; pass `enabled: false` without `inventory.view_cost`. */
export function useStockValue(options: { enabled?: boolean } = {}) {
  const { stock } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.stockValue,
    queryFn: ({ signal }) => stock.value(signal),
    enabled: options.enabled ?? true,
  });
}

/** Stock card of one ingredient (INV-43); `query` null waits. */
export function useStockCard(query: StockCardQuery | null) {
  const { stock } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.stockCard(query),
    queryFn: query ? ({ signal }) => stock.card(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}

/** Stock state of each refund of an order (D-59); `orderId` null waits. */
export function useRefundStockReturns(orderId: string | null, options: { enabled?: boolean } = {}) {
  const { stock } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.refundReturns(orderId ?? ''),
    queryFn:
      orderId && (options.enabled ?? true)
        ? ({ signal }) => stock.refundReturns(orderId, signal)
        : skipToken,
  });
}

/** Gives one refund back to stock (INV-31). */
export function useReturnRefundToStock() {
  const { stock } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateRefundStockReturnInput) => stock.returnRefund(input),
    onSuccess: invalidate,
  });
}

/** Cost of goods of a paid order (INV-34); `orderId` null waits. */
export function useSaleCost(orderId: string | null, options: { enabled?: boolean } = {}) {
  const { stock } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.saleCost(orderId ?? ''),
    queryFn:
      orderId && (options.enabled ?? true)
        ? ({ signal }) => stock.saleCost(orderId, signal)
        : skipToken,
  });
}

/** Sets the minimum stock of an ingredient at the working branch (INV-44, M6-15). */
export function useSetBranchMinStock() {
  const { stock } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: SetBranchMinStock) => stock.setMinStock(input),
    onSuccess: invalidate,
  });
}
