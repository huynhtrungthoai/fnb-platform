import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';
import { useRealtimeEvent, useRealtimeStatus } from '../realtime/use-realtime';

import type { KitchenPriority, KitchenTicketListQuery, SetTicketItemStatus } from '@fnb/contract';

/** How often kitchen screens reload while the socket is down (04 "Realtime"). */
export const KITCHEN_POLL_MS = 10_000;

/**
 * Reloads the kitchen queries on every kitchen signal, and polls while the socket is not
 * connected, so a screen never freezes silently (04 "Realtime"). Returns the poll interval.
 */
function useKitchenSignals(): number | false {
  const queryClient = useQueryClient();
  const status = useRealtimeStatus();
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.kitchen.all });
  };
  useRealtimeEvent('ticket.created', reload);
  useRealtimeEvent('ticket.updated', reload);
  useRealtimeEvent('order.ready', reload);
  useRealtimeEvent('order.updated', reload);
  return status === 'connected' ? false : KITCHEN_POLL_MS;
}

/** Tickets of the working branch, live (KDS-20, 25); needs `kitchen.view`. */
export function useKitchenTickets(query: Partial<KitchenTicketListQuery>) {
  const { kitchen } = useApi();
  const poll = useKitchenSignals();
  return useQuery({
    queryKey: queryKeys.kitchen.tickets(query),
    queryFn: ({ signal }) => kitchen.tickets(query, signal),
    refetchInterval: poll,
  });
}

/** The counter's board, live (KDS-24); needs `kitchen.view`. */
export function usePickupBoard() {
  const { kitchen } = useApi();
  const poll = useKitchenSignals();
  return useQuery({
    queryKey: queryKeys.kitchen.pickup,
    queryFn: ({ signal }) => kitchen.pickup(signal),
    refetchInterval: poll,
  });
}

function useInvalidateKitchen() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.kitchen.all });
}

/** Starts or finishes a whole ticket (KDS-21). */
export function useMoveTicket() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateKitchen();
  return useMutation({
    mutationFn: ({ id, to }: { id: string; to: 'start' | 'done' }) =>
      to === 'start' ? kitchen.startTicket(id) : kitchen.finishTicket(id),
    onSuccess: invalidate,
  });
}

/** Puts a ticket finished by mistake back on the board (KDS-25). */
export function useUndoTicket() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateKitchen();
  return useMutation({
    mutationFn: (id: string) => kitchen.undoTicket(id),
    onSuccess: invalidate,
  });
}

/** Moves one line of a ticket (KDS-21). */
export function useSetTicketItem() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateKitchen();
  return useMutation({
    mutationFn: ({
      id,
      itemId,
      input,
    }: {
      id: string;
      itemId: string;
      input: SetTicketItemStatus;
    }) => kitchen.setTicketItem(id, itemId, input),
    onSuccess: invalidate,
  });
}

/** Rushes or holds an order in the kitchen (KDS-12). */
export function useSetKitchenPriority() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateKitchen();
  return useMutation({
    mutationFn: ({ orderId, priority }: { orderId: string; priority: KitchenPriority }) =>
      kitchen.setPriority(orderId, priority),
    onSuccess: invalidate,
  });
}

/** Hands an order to its customer at the counter. */
export function useHandOver() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateKitchen();
  return useMutation({
    mutationFn: (orderId: string) => kitchen.handOver(orderId),
    onSuccess: invalidate,
  });
}
