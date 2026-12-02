import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type {
  CreateOrderReasonInput,
  OrderListQuery,
  ReasonKind,
  UpdateOrderReason,
} from '@fnb/contract';

/** Orders of the working branch from the server (POS-40); pass `enabled: false` offline. */
export function useOrders(query: Partial<OrderListQuery>, options: { enabled?: boolean } = {}) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.list(query),
    queryFn: ({ signal }) => orders.list(query, signal),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

/** One order from the server (POS-41); `id` null waits. */
export function useOrder(id: string | null, options: { enabled?: boolean } = {}) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.detail(id ?? ''),
    queryFn: ({ signal }) => orders.get(id ?? '', signal),
    enabled: id !== null && (options.enabled ?? true),
  });
}

/** Key figures of one business day of the working branch (Admin BH1). */
export function useOrderDaySummary(businessDate: string) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.daySummary(businessDate),
    queryFn: ({ signal }) => orders.daySummary(businessDate, signal),
  });
}

/** History of one order (Admin BH2); `id` null waits. */
export function useOrderEvents(id: string | null) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.events(id ?? ''),
    queryFn: ({ signal }) => orders.events(id ?? '', signal),
    enabled: id !== null,
  });
}

/** Payments of one order; `id` null waits. */
export function useOrderPayments(id: string | null) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.payments(id ?? ''),
    queryFn: ({ signal }) => orders.payments(id ?? '', signal),
    enabled: id !== null,
  });
}

/** Refunds of one order; `id` null waits. */
export function useOrderRefunds(id: string | null) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.refunds(id ?? ''),
    queryFn: ({ signal }) => orders.refunds(id ?? '', signal),
    enabled: id !== null,
  });
}

/** Reasons offered at the working branch (POS-24), of one kind or all. */
export function useOrderReasons(kind?: ReasonKind, options: { enabled?: boolean } = {}) {
  const { orders } = useApi();
  return useQuery({
    queryKey: queryKeys.orders.reasons(kind ?? 'all'),
    queryFn: ({ signal }) => orders.reasons(kind, signal),
    enabled: options.enabled ?? true,
  });
}

function useInvalidateReasons() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['orders', 'reasons'] });
}

/** Adds a reason (M3-29). */
export function useCreateOrderReason() {
  const { orders } = useApi();
  const invalidate = useInvalidateReasons();
  return useMutation({
    mutationFn: (input: CreateOrderReasonInput) => orders.createReason(input),
    onSuccess: invalidate,
  });
}

/** Renames a reason. */
export function useUpdateOrderReason() {
  const { orders } = useApi();
  const invalidate = useInvalidateReasons();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateOrderReason }) =>
      orders.updateReason(id, input),
    onSuccess: invalidate,
  });
}

/** Deletes a reason (soft delete; orders keep their text). */
export function useDeleteOrderReason() {
  const { orders } = useApi();
  const invalidate = useInvalidateReasons();
  return useMutation({
    mutationFn: (id: string) => orders.removeReason(id),
    onSuccess: invalidate,
  });
}
