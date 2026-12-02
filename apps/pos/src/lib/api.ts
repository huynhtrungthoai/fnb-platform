import { createApiClient, createQueryClient, createStorageTokenStore } from '@fnb/api-client';
import { DEVICE_HEADER } from '@fnb/contract';

import { deviceStore } from '../features/device/device-store';

/** Where the staff session tokens are kept on this device. */
const TOKEN_STORAGE_KEY = 'fnb.pos.session';

// Falls back to the local API so a missing .env never crashes the dev server.
const baseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

/**
 * The API client of the POS. Requests carry the device token and work at the device's branch;
 * staff sessions are bound to the device (CORE-33).
 */
export const api = createApiClient({
  baseUrl,
  tokenStore: createStorageTokenStore(window.localStorage, TOKEN_STORAGE_KEY),
  getBranchId: () => deviceStore.get()?.branchId ?? null,
  getHeaders: () => {
    const token = deviceStore.get()?.deviceToken;
    return token ? { [DEVICE_HEADER]: token } : {};
  },
});

/** The query cache of the POS (reads that only work online: order list, session report). */
export const queryClient = createQueryClient();
