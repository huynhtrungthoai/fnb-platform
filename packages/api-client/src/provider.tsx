import { QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect } from 'react';

import { queryKeys } from './query-keys';

import type { ApiClient } from './create-api-client';
import type { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const ApiContext = createContext<ApiClient | null>(null);

/** Props of `ApiProvider`. */
export interface ApiProviderProps {
  client: ApiClient;
  queryClient: QueryClient;
  children?: ReactNode;
}

/**
 * Gives the screens the API client and the query cache. When the session ends for good, `me`
 * becomes `null` and the other cached data is dropped, so route guards send the user to sign in.
 * Socket signals refresh the cache: `permissions.changed` reloads `me`, a reconnect reloads all.
 */
export function ApiProvider({ client, queryClient, children }: ApiProviderProps) {
  useEffect(
    () =>
      client.http.onSessionExpired(() => {
        client.realtime.disconnect();
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
        queryClient.setQueryData(queryKeys.auth.me, null);
      }),
    [client, queryClient],
  );
  useEffect(() => {
    // 06 section 7.2: permissions changed, reload what the user may do.
    const offPermissions = client.realtime.on('permissions.changed', () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.auth.me });
    });
    // MENU-40: the menu changed somewhere; menu screens reload (POS compares versions itself).
    const offCatalog = client.realtime.on('catalog.changed', () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
    });
    // 04 "Realtime": events missed while disconnected are not replayed, so reload everything shown.
    const offReconnect = client.realtime.onReconnect(() => {
      void queryClient.invalidateQueries();
    });
    return () => {
      offPermissions();
      offCatalog();
      offReconnect();
    };
  }, [client, queryClient]);
  return (
    <ApiContext.Provider value={client}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiContext.Provider>
  );
}

/** The API client of the app; only inside `ApiProvider`. */
export function useApi(): ApiClient {
  const client = useContext(ApiContext);
  if (!client) {
    throw new Error('useApi must be used inside ApiProvider');
  }
  return client;
}
