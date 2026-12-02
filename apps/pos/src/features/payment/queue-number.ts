import { z } from 'zod';

import { db } from '../../lib/db';

import type { PosDatabase } from '../../lib/db';

const KEY = 'queue-counter';
const counterSchema = z.object({ businessDate: z.string(), number: z.number().int().min(0) });

/**
 * The next call number the device gives while offline (POS-09): counted from 1 each business day,
 * printed with the device prefix (`P01-15`) so it never collides with the server's numbers.
 */
export function nextOfflineQueueNumber(
  businessDate: string,
  database: PosDatabase = db,
): Promise<number> {
  return database.transaction('rw', database.kv, async () => {
    const parsed = counterSchema.safeParse((await database.kv.get(KEY))?.value);
    const current =
      parsed.success && parsed.data.businessDate === businessDate ? parsed.data.number : 0;
    const next = current + 1;
    await database.kv.put({ key: KEY, value: { businessDate, number: next } });
    return next;
  });
}

/** The device part of the device code (`Q1-P01` → `P01`), the prefix of offline numbers. */
export function queuePrefixOf(deviceCode: string, branchCode: string): string {
  return deviceCode.startsWith(`${branchCode}-`)
    ? deviceCode.slice(branchCode.length + 1)
    : deviceCode;
}

/** The call number as shown and printed: `045`, or `P01-15` when given offline. */
export function formatQueueNumber(number: number | null, prefix: string | null): string | null {
  if (number === null) {
    return null;
  }
  const digits = String(number).padStart(3, '0');
  return prefix ? `${prefix}-${digits}` : digits;
}
