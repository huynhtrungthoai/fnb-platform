import { z } from 'zod';

import { db } from '../../lib/db';

import type { PosDatabase } from '../../lib/db';

/** Wrong PINs typed offline before the device locks the person out locally (D-29: 5). */
export const OFFLINE_PIN_MAX_FAILURES = 5;

const KEY = 'pin-failures';

const failuresSchema = z.record(
  z.string(),
  z.object({
    /** Wrong PINs in a row on this device. */
    count: z.number().int().min(0),
    /** Wrong PINs not reported to the server yet (`staff.pin_failed`, 06 section 7.3). */
    unreported: z.number().int().min(0),
  }),
);

/** Wrong offline PINs of each person on this device. */
export type PinFailures = z.infer<typeof failuresSchema>;

/** Reads the counters; damaged data counts as none. */
export async function readPinFailures(database: PosDatabase = db): Promise<PinFailures> {
  const parsed = failuresSchema.safeParse((await database.kv.get(KEY))?.value);
  return parsed.success ? parsed.data : {};
}

/** Counts one wrong offline PIN; returns the count in a row. */
export async function recordPinFailure(
  userId: string,
  database: PosDatabase = db,
): Promise<number> {
  return database.transaction('rw', database.kv, async () => {
    const failures = await readPinFailures(database);
    const current = failures[userId] ?? { count: 0, unreported: 0 };
    const next = { count: current.count + 1, unreported: current.unreported + 1 };
    await database.kv.put({ key: KEY, value: { ...failures, [userId]: next } });
    return next.count;
  });
}

/** Clears the count in a row after a right PIN; unreported failures are kept for the server. */
export async function resetPinFailures(userId: string, database: PosDatabase = db): Promise<void> {
  await database.transaction('rw', database.kv, async () => {
    const failures = await readPinFailures(database);
    const current = failures[userId];
    if (current) {
      await database.kv.put({
        key: KEY,
        value: { ...failures, [userId]: { ...current, count: 0 } },
      });
    }
  });
}

/** Takes the failures not reported yet, marking them reported in the same step. */
export async function takeUnreportedPinFailures(
  database: PosDatabase = db,
): Promise<{ userId: string; count: number }[]> {
  return database.transaction('rw', database.kv, async () => {
    const failures = await readPinFailures(database);
    const taken = Object.entries(failures)
      .filter(([, value]) => value.unreported > 0)
      .map(([userId, value]) => ({ userId, count: value.unreported }));
    const next = Object.fromEntries(
      Object.entries(failures).map(([userId, value]) => [userId, { ...value, unreported: 0 }]),
    );
    await database.kv.put({ key: KEY, value: next });
    return taken;
  });
}
