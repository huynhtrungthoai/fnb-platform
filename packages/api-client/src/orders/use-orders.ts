import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { OrderListQuery } from '@fnb/contract';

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
