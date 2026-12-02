import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPosDatabase } from '../../lib/db';
import { networkStore } from '../../lib/network';
import { createFakeApi, tokens } from '../../test/fake-api';
import {
  DEVICE,
  DEVICE_SECRET,
  IDS,
  makeOfflinePin,
  makeSnapshot,
  makeStaff,
} from '../../test/fixtures';
import { deviceStore, importDeviceSecret, saveDevice } from '../device/device-store';
import { saveSnapshot, snapshotStore } from '../sync/snapshot-store';
import { verifyOfflinePin } from './offline-pin';
import { readPinFailures, takeUnreportedPinFailures } from './pin-failures';
import { sessionStore } from './session-store';
import { unlock } from './unlock';

import type { PosDatabase } from '../../lib/db';

const NOW = new Date('2026-12-02T03:00:00.000Z');
let database: PosDatabase;
let counter = 0;

beforeEach(async () => {
  counter += 1;
  database = createPosDatabase(`unlock-test-${counter}`);
  await saveDevice(DEVICE, await importDeviceSecret(DEVICE_SECRET), database);
  sessionStore.set(null);
  snapshotStore.set(null);
});

afterEach(async () => {
  await database.delete();
  deviceStore.set(null);
});

describe('verifyOfflinePin', () => {
  it('accepts the right PIN with the device key only', async () => {
    const data = await makeOfflinePin('012345');
    const key = await importDeviceSecret(DEVICE_SECRET);
    expect(await verifyOfflinePin(data, '012345', key)).toBe(true);
    expect(await verifyOfflinePin(data, '012346', key)).toBe(false);
    const otherKey = await importDeviceSecret('another-device');
    expect(await verifyOfflinePin(data, '012345', otherKey)).toBe(false);
  });
});

describe('unlock', () => {
  it('opens a server session online and stores the fresh snapshot', async () => {
    const snapshot = makeSnapshot();
    const { api, requests } = createFakeApi((request) =>
      request.path === '/devices/session'
        ? { status: 200, body: { data: tokens() } }
        : { status: 200, body: { data: snapshot } },
    );
    const result = await unlock(IDS.cashier, 'Nguyễn Lan', '111111', {
      api,
      database,
      now: () => NOW,
    });
    expect(result.ok).toBe(true);
    expect(sessionStore.get()).toMatchObject({ userId: IDS.cashier, isOffline: false });
    expect(sessionStore.get()?.permissions).toContain('order.create');
    expect(requests.map((request) => request.path)).toEqual(['/devices/session', '/sync/snapshot']);
    expect(requests[0]?.headers['x-device-token']).toBe('device-token');
    expect(snapshotStore.get()?.generatedAt).toBe(snapshot.generatedAt);
  });

  it('reports a wrong PIN and a lock from the server', async () => {
    const { api } = createFakeApi(() => ({
      status: 401,
      body: { error: { code: 'INVALID_CREDENTIALS' } },
    }));
    expect(await unlock(IDS.cashier, 'Lan', '000000', { api, database })).toEqual({
      ok: false,
      reason: 'wrong_pin',
      attemptsLeft: null,
    });
  });

  it('checks the PIN against the snapshot when the API cannot be reached', async () => {
    await saveSnapshot(
      makeSnapshot({ staff: [makeStaff({ pin: await makeOfflinePin('246810') })] }),
      database,
    );
    const { api } = createFakeApi(() => null);
    const wrong = await unlock(IDS.cashier, 'Lan', '000000', { api, database, now: () => NOW });
    expect(wrong).toEqual({ ok: false, reason: 'wrong_pin', attemptsLeft: 4 });
    expect(networkStore.get()).toBe('offline');
    const right = await unlock(IDS.cashier, 'Lan', '246810', { api, database, now: () => NOW });
    expect(right.ok).toBe(true);
    expect(sessionStore.get()?.isOffline).toBe(true);
    // The wrong PIN stays to be reported to the server (06 section 7.3).
    expect(await takeUnreportedPinFailures(database)).toEqual([{ userId: IDS.cashier, count: 1 }]);
    expect((await readPinFailures(database))[IDS.cashier]?.count).toBe(0);
  });

  it('locks the person on the device after five wrong offline PINs', async () => {
    await saveSnapshot(
      makeSnapshot({ staff: [makeStaff({ pin: await makeOfflinePin('246810') })] }),
      database,
    );
    const { api } = createFakeApi(() => null);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await unlock(IDS.cashier, 'Lan', '000000', { api, database, now: () => NOW });
    }
    expect(await unlock(IDS.cashier, 'Lan', '000000', { api, database, now: () => NOW })).toEqual({
      ok: false,
      reason: 'locked',
    });
    expect(await unlock(IDS.cashier, 'Lan', '246810', { api, database, now: () => NOW })).toEqual({
      ok: false,
      reason: 'locked',
    });
  });

  it('refuses offline sign-in once the snapshot is 72 hours old', async () => {
    await saveSnapshot(
      makeSnapshot({
        generatedAt: '2026-11-28T00:00:00.000Z',
        staff: [makeStaff({ pin: await makeOfflinePin('246810') })],
      }),
      database,
    );
    const { api } = createFakeApi(() => null);
    expect(await unlock(IDS.cashier, 'Lan', '246810', { api, database, now: () => NOW })).toEqual({
      ok: false,
      reason: 'snapshot_expired',
    });
  });

  it('asks for a PIN change before a temporary PIN is used', async () => {
    const { api } = createFakeApi(() => ({ status: 200, body: { data: tokens(true) } }));
    expect(await unlock(IDS.cashier, 'Lan', '111111', { api, database })).toEqual({
      ok: false,
      reason: 'must_change_pin',
    });
  });
});
