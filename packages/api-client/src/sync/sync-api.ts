import { syncPushResultSchema, syncSnapshotSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { SyncCommand, SyncPushResult, SyncSnapshot } from '@fnb/contract';

/** Offline sync of a POS (SYNC-01 → 07); both calls need a staff session on the device. */
export interface SyncApi {
  /** Everything the device needs to sell offline, valid until `expiresAt`. */
  snapshot(signal?: AbortSignal): Promise<SyncSnapshot>;
  /** Sends outbox commands; one result per command, in the order sent. */
  push(commands: readonly SyncCommand[], signal?: AbortSignal): Promise<SyncPushResult>;
}

/** Binds the sync calls to an HTTP client. */
export function createSyncApi(http: HttpClient): SyncApi {
  return {
    snapshot: (signal) => http.get('/sync/snapshot', syncSnapshotSchema, signal ? { signal } : {}),
    push: (commands, signal) =>
      http.post('/sync/push', syncPushResultSchema, {
        body: { commands },
        ...(signal ? { signal } : {}),
      }),
  };
}
