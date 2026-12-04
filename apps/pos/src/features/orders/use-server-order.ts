import { useQueryClient } from '@tanstack/react-query';

import { queryKeys, useApi, useOrder, useOrderRefunds } from '@fnb/api-client';

import { reportRequest } from '../../lib/network';

import type { Order, Refund } from '@fnb/contract';

/** An order and its refunds as the server has them; null parts could not be read. */
export interface ServerOrderState {
  order: Order | null;
  refunds: Refund[] | null;
}

/**
 * The server's copy of an order and its refunds (D-62): shown while `enabled` (online), and read
 * again with `reload` before a refund opens and before it is confirmed, so a refund another
 * device gave is seen. `reload` never retries and resolves with nulls when the server cannot be
 * read (offline, or an order of this device not synced yet).
 */
export function useServerOrder(orderId: string, enabled: boolean) {
  const { orders } = useApi();
  const queryClient = useQueryClient();
  const order = useOrder(orderId, { enabled });
  const refunds = useOrderRefunds(enabled ? orderId : null);

  async function read<T>(queryKey: readonly unknown[], load: () => Promise<T>): Promise<T | null> {
    try {
      // A read of its own, not the screen's query: that one may be waiting out its retries, and
      // what another device did a moment ago must count. The answer goes into the cache.
      const data = await load();
      queryClient.setQueryData(queryKey, data);
      reportRequest(null);
      return data;
    } catch (error) {
      reportRequest(error);
      return null;
    }
  }

  async function reload(): Promise<ServerOrderState> {
    const [nextOrder, nextRefunds] = await Promise.all([
      read(queryKeys.orders.detail(orderId), () => orders.get(orderId)),
      read(queryKeys.orders.refunds(orderId), () => orders.refunds(orderId)),
    ]);
    return { order: nextOrder, refunds: nextRefunds };
  }

  const state: ServerOrderState | null = enabled
    ? { order: order.data ?? null, refunds: refunds.data ?? null }
    : null;
  return { order, refunds, state, reload };
}
