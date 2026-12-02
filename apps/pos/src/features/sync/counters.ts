import { formatInvoiceNumber } from '@fnb/contract';

import { db } from '../../lib/db';

import type { PosDatabase } from '../../lib/db';

/** Key of the last invoice number the device printed (SYNC-06). */
const INVOICE_KEY = 'invoice-counter';

async function readNumber(database: PosDatabase, key: string): Promise<number> {
  const value: unknown = (await database.kv.get(key))?.value;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/** Takes the next invoice number of the device, offline included (SYNC-06). */
export function nextInvoiceNumber(deviceCode: string, database: PosDatabase = db): Promise<string> {
  return database.transaction('rw', database.kv, async () => {
    const next = (await readNumber(database, INVOICE_KEY)) + 1;
    await database.kv.put({ key: INVOICE_KEY, value: next });
    return formatInvoiceNumber(deviceCode, next);
  });
}

/**
 * Raises the invoice counter to the last number the server holds for the device, so a device
 * whose data was wiped never prints a number twice (SYNC-06, M3-15). Never lowers it.
 */
export async function ensureInvoiceNumberAtLeast(
  lastNumber: number,
  database: PosDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.kv, async () => {
    if (lastNumber > (await readNumber(database, INVOICE_KEY))) {
      await database.kv.put({ key: INVOICE_KEY, value: lastNumber });
    }
  });
}
