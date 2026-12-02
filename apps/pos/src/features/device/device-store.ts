import { z } from 'zod';

import { deviceKindSchema } from '@fnb/contract';

import { db } from '../../lib/db';
import { createStore } from '../../lib/store';

import type { PosDatabase } from '../../lib/db';

/** What the device keeps about its registration (CORE-30). The secret is kept apart, as a key. */
export const deviceRecordSchema = z.object({
  deviceId: z.uuid(),
  code: z.string(),
  name: z.string(),
  kind: deviceKindSchema,
  branchId: z.uuid(),
  branchName: z.string(),
  branchCode: z.string(),
  /** Long-lived token sent as `X-Device-Token`; revocable from Admin. */
  deviceToken: z.string().min(1),
  registeredAt: z.iso.datetime(),
});

/** What the device keeps about its registration. */
export type DeviceRecord = z.infer<typeof deviceRecordSchema>;

const DEVICE_KEY = 'device';
const SECRET_KEY = 'device-secret-key';

/** The registration of this device; null until it is registered. Loaded at start-up. */
export const deviceStore = createStore<DeviceRecord | null>(null);

/** Reads the registration from the local database into `deviceStore`. */
export async function loadDevice(database: PosDatabase = db): Promise<DeviceRecord | null> {
  const row = await database.kv.get(DEVICE_KEY);
  const parsed = deviceRecordSchema.safeParse(row?.value);
  const device = parsed.success ? parsed.data : null;
  deviceStore.set(device);
  return device;
}

/**
 * The device secret becomes a non-extractable HMAC key (06 section 7.3): script on the page can
 * use it to check a PIN but cannot read it back, and the snapshot alone is useless without it.
 */
export async function importDeviceSecret(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

/** Stores a fresh registration and its key; replaces any earlier one. */
export async function saveDevice(
  device: DeviceRecord,
  secretKey: CryptoKey,
  database: PosDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.kv, async () => {
    await database.kv.put({ key: DEVICE_KEY, value: device });
    await database.kv.put({ key: SECRET_KEY, value: secretKey });
  });
  deviceStore.set(device);
}

/** The HMAC key of the device secret, or null when missing or not a key. */
export async function loadDeviceKey(database: PosDatabase = db): Promise<CryptoKey | null> {
  const row = await database.kv.get(SECRET_KEY);
  const value: unknown = row?.value;
  return typeof CryptoKey !== 'undefined' && value instanceof CryptoKey ? value : null;
}

/** Forgets the registration, for a revoked device that must register again. */
export async function forgetDevice(database: PosDatabase = db): Promise<void> {
  await database.kv.bulkDelete([DEVICE_KEY, SECRET_KEY]);
  deviceStore.set(null);
}
