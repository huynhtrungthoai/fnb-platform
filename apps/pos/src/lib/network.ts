import { isApiError } from '@fnb/api-client';

import { createStore } from './store';

/** Whether the device reaches the API now (SYNC-05). */
export type NetworkState = 'online' | 'offline';

function initialState(): NetworkState {
  return typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online';
}

/**
 * Network state of the POS. The browser's flag only says a network exists; a failed request to
 * the API also counts as offline until the next request succeeds.
 */
export const networkStore = createStore<NetworkState>(initialState());

/** True when an error means the API could not be reached (no network, timeout, 5xx). */
export function isUnreachable(error: unknown): boolean {
  return isApiError(error) && (error.code === 'NETWORK_ERROR' || error.status >= 500);
}

/** Records the outcome of a request to the API. */
export function reportRequest(error: unknown): void {
  if (error === null) {
    networkStore.set('online');
  } else if (isUnreachable(error)) {
    networkStore.set('offline');
  }
}

/** Follows the browser's online and offline events; returns a function that stops. */
export function watchBrowserNetwork(onOnline?: () => void): () => void {
  const handleOnline = () => {
    networkStore.set('online');
    onOnline?.();
  };
  const handleOffline = () => {
    networkStore.set('offline');
  };
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
