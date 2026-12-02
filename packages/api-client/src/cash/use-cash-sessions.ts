import { useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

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
