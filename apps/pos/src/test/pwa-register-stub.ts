/** Stand-in for `virtual:pwa-register/react` in tests: no service worker, nothing to update. */
export function useRegisterSW() {
  return {
    offlineReady: [false, () => undefined] as const,
    needRefresh: [false, () => undefined] as const,
    updateServiceWorker: () => Promise.resolve(),
  };
}
