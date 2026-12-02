import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { ApproveCashSession, CashSessionListQuery } from '@fnb/contract';

/** The device's open cashier session as the server sees it (CASH-03). */
export function useCurrentCashSession(options: { enabled?: boolean } = {}) {
  const { cashSessions } = useApi();
  return useQuery({
    queryKey: queryKeys.cashSessions.current,
    queryFn: ({ signal }) => cashSessions.current(signal),
    enabled: options.enabled ?? true,
  });
}

/** The report of one session (CASH-07); `id` null waits. */
export function useCashSessionReport(id: string | null, options: { enabled?: boolean } = {}) {
  const { cashSessions } = useApi();
  return useQuery({
    queryKey: queryKeys.cashSessions.report(id ?? ''),
    queryFn: ({ signal }) => cashSessions.report(id ?? '', signal),
    enabled: id !== null && (options.enabled ?? true),
  });
}

/** Sessions of the working branch (CASH-09); pass `enabled: false` without the permission. */
export function useCashSessions(
  query: Partial<CashSessionListQuery>,
  options: { enabled?: boolean } = {},
) {
  const { cashSessions } = useApi();
  return useQuery({
    queryKey: queryKeys.cashSessions.list(query),
    queryFn: ({ signal }) => cashSessions.list(query, signal),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

/** Approves a closed session (CASH-09); the lists and the report reload. */
export function useApproveCashSession() {
  const { cashSessions } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ApproveCashSession }) =>
      cashSessions.approve(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.cashSessions.all }),
  });
}
