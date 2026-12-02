import { syncSnapshotSchema } from '@fnb/contract';

import { db } from '../../lib/db';
import { createStore } from '../../lib/store';

import type { PosDatabase } from '../../lib/db';
import type { SyncSnapshot } from '@fnb/contract';

const SNAPSHOT_KEY = 'snapshot';

/** The last snapshot the device downloaded (SYNC-01); null before the first one. */
export const snapshotStore = createStore<SyncSnapshot | null>(null);

/** Reads the stored snapshot; a damaged or outdated one counts as missing. */
export async function loadSnapshot(database: PosDatabase = db): Promise<SyncSnapshot | null> {
  const row = await database.kv.get(SNAPSHOT_KEY);
  const parsed = syncSnapshotSchema.safeParse(row?.value);
  const snapshot = parsed.success ? parsed.data : null;
  snapshotStore.set(snapshot);
  return snapshot;
}

/** Keeps a fresh snapshot; it replaces the old one whole (SYNC-02). */
export async function saveSnapshot(
  snapshot: SyncSnapshot,
  database: PosDatabase = db,
): Promise<void> {
  await database.kv.put({ key: SNAPSHOT_KEY, value: snapshot });
  snapshotStore.set(snapshot);
}

/**
 * True once the snapshot is past `expiresAt` (72 hours after it was made, D-22): the device then
 * needs the network before selling again, so a lock or a revoked device cannot be ignored forever.
 */
export function isSnapshotExpired(snapshot: SyncSnapshot | null, now: Date = new Date()): boolean {
  if (!snapshot) {
    return true;
  }
  const expiresAt = new Date(snapshot.expiresAt).getTime();
  return Number.isNaN(expiresAt) || expiresAt <= now.getTime();
}

/** Hours left before the snapshot expires, rounded down; 0 when expired. */
export function hoursUntilExpiry(snapshot: SyncSnapshot | null, now: Date = new Date()): number {
  if (!snapshot) {
    return 0;
  }
  const left = new Date(snapshot.expiresAt).getTime() - now.getTime();
  return Number.isNaN(left) ? 0 : Math.max(0, Math.floor(left / 3_600_000));
}
