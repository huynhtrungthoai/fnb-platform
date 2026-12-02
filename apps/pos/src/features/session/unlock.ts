import { isApiError } from '@fnb/api-client';

import { db } from '../../lib/db';
import { isUnreachable, reportRequest } from '../../lib/network';
import { deviceStore, loadDeviceKey } from '../device/device-store';
import { ensureInvoiceNumberAtLeast } from '../sync/counters';
import { createDexieOutboxStorage } from '../sync/dexie-outbox-storage';
import { isSnapshotExpired, saveSnapshot, snapshotStore } from '../sync/snapshot-store';
import { verifyOfflinePin } from './offline-pin';
import {
  OFFLINE_PIN_MAX_FAILURES,
  readPinFailures,
  recordPinFailure,
  resetPinFailures,
} from './pin-failures';
import { sessionStore } from './session-store';

import type { PosDatabase } from '../../lib/db';
import type { StaffSession } from './session-store';
import type { ApiClient } from '@fnb/api-client';
import type { SyncSnapshot } from '@fnb/contract';

/** Why the lock screen did not open. */
export type UnlockFailure =
  /** Wrong PIN; `attemptsLeft` is known for offline checks only. */
  | { reason: 'wrong_pin'; attemptsLeft: number | null }
  | { reason: 'locked' }
  /** A temporary PIN must be changed in Admin first. */
  | { reason: 'must_change_pin' }
  /** Offline and the snapshot is missing or older than 72 hours. */
  | { reason: 'snapshot_expired' }
  /** Offline and this person has no offline PIN data, or the device key is missing. */
  | { reason: 'offline_unavailable' }
  | { reason: 'device_revoked' }
  | { reason: 'error'; code: string };

/** Result of an unlock. */
export type UnlockResult = { ok: true; session: StaffSession } | ({ ok: false } & UnlockFailure);

export interface UnlockOptions {
  api: ApiClient;
  database?: PosDatabase;
  now?: () => Date;
}

function sessionFrom(
  snapshot: SyncSnapshot | null,
  userId: string,
  fallbackName: string,
  isOffline: boolean,
  now: Date,
): StaffSession {
  const staff = snapshot?.staff.find((person) => person.userId === userId);
  return {
    userId,
    fullName: staff?.fullName ?? fallbackName,
    roleName: staff?.roleName ?? null,
    permissions: staff?.permissions ?? [],
    limits: staff?.limits ?? null,
    isOffline,
    unlockedAt: now.toISOString(),
  };
}

async function unlockOffline(
  userId: string,
  fallbackName: string,
  pin: string,
  database: PosDatabase,
  now: Date,
): Promise<UnlockResult> {
  const snapshot = snapshotStore.get();
  if (!snapshot || isSnapshotExpired(snapshot, now)) {
    return { ok: false, reason: 'snapshot_expired' };
  }
  const staff = snapshot.staff.find((person) => person.userId === userId);
  if (!staff) {
    return { ok: false, reason: 'offline_unavailable' };
  }
  if (staff.isLocked) {
    return { ok: false, reason: 'locked' };
  }
  if (staff.mustChangePin) {
    return { ok: false, reason: 'must_change_pin' };
  }
  const deviceKey = await loadDeviceKey(database);
  if (!staff.pin || !deviceKey) {
    return { ok: false, reason: 'offline_unavailable' };
  }
  if (await verifyOfflinePin(staff.pin, pin, deviceKey)) {
    await resetPinFailures(userId, database);
    return { ok: true, session: sessionFrom(snapshot, userId, fallbackName, true, now) };
  }
  const failures = await recordPinFailure(userId, database);
  if (failures >= OFFLINE_PIN_MAX_FAILURES) {
    return { ok: false, reason: 'locked' };
  }
  return { ok: false, reason: 'wrong_pin', attemptsLeft: OFFLINE_PIN_MAX_FAILURES - failures };
}

/**
 * Opens a staff session on the device (CORE-13, D-22). Online the server checks the PIN and
 * gives tokens, then the snapshot is refreshed; when the API cannot be reached the PIN is
 * checked against the snapshot instead, until it expires.
 */
export async function unlock(
  userId: string,
  fullName: string,
  pin: string,
  { api, database = db, now = () => new Date() }: UnlockOptions,
): Promise<UnlockResult> {
  const device = deviceStore.get();
  if (!device) {
    return { ok: false, reason: 'device_revoked' };
  }
  const localCount = (await readPinFailures(database))[userId]?.count ?? 0;
  try {
    await api.posDevice.openSession(device.deviceToken, { userId, pin });
    reportRequest(null);
  } catch (error) {
    reportRequest(error);
    if (isUnreachable(error)) {
      if (localCount >= OFFLINE_PIN_MAX_FAILURES) {
        return { ok: false, reason: 'locked' };
      }
      const result = await unlockOffline(userId, fullName, pin, database, now());
      if (result.ok) {
        sessionStore.set(result.session);
      }
      return result;
    }
    const code = isApiError(error) ? error.code : 'INTERNAL_ERROR';
    switch (code) {
      case 'INVALID_CREDENTIALS':
        return { ok: false, reason: 'wrong_pin', attemptsLeft: null };
      case 'ACCOUNT_LOCKED':
        return { ok: false, reason: 'locked' };
      case 'DEVICE_REVOKED':
      case 'DEVICE_INVALID':
        return { ok: false, reason: 'device_revoked' };
      default:
        return { ok: false, reason: 'error', code };
    }
  }
  await resetPinFailures(userId, database);
  if (api.http.tokenStore.get()?.mustChangePin) {
    return { ok: false, reason: 'must_change_pin' };
  }
  try {
    const snapshot = await api.sync.snapshot();
    await saveSnapshot(snapshot, database);
    // SYNC-06: a device whose data was wiped counts on from the server's numbers.
    await createDexieOutboxStorage(database).ensureSeqAtLeast(snapshot.counters.lastSeq);
    await ensureInvoiceNumberAtLeast(snapshot.counters.lastInvoiceNumber, database);
  } catch (error) {
    // The session works with the snapshot already on the device; a missing one shows an error.
    reportRequest(error);
    if (!snapshotStore.get()) {
      return { ok: false, reason: 'error', code: isApiError(error) ? error.code : 'NETWORK_ERROR' };
    }
  }
  const session = sessionFrom(snapshotStore.get(), userId, fullName, false, now());
  sessionStore.set(session);
  return { ok: true, session };
}
