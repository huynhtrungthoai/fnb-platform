import { z } from 'zod';

import { db } from '../../lib/db';

import type { PosDatabase } from '../../lib/db';

const KEY = 'received-document-codes';
/** Codes kept by document id; the oldest go first. Enough for days of offline work. */
const MAX_CODES = 500;

const receivedCodesSchema = z.record(z.string(), z.string());

async function readCodes(database: PosDatabase): Promise<Record<string, string>> {
  const parsed = receivedCodesSchema.safeParse((await database.kv.get(KEY))?.value);
  return parsed.success ? parsed.data : {};
}

/**
 * Remembers the codes `/sync/push` answered, by the id of the document they belong to (M3-41).
 * A push can answer a code before the device has stored the document that asked for it (the
 * push of another action ran meanwhile); storing the document then takes its code from here.
 * Call inside a `rw` transaction on `kv` so it is ordered with the stores that read it.
 */
export async function rememberCodes(
  codes: readonly { id: string; code: string }[],
  database: PosDatabase = db,
): Promise<void> {
  if (codes.length === 0) {
    return;
  }
  const current = new Map(Object.entries(await readCodes(database)));
  for (const { id, code } of codes) {
    // Moved to the end: the newest codes are the ones kept.
    current.delete(id);
    current.set(id, code);
  }
  const kept = [...current.entries()].slice(-MAX_CODES);
  await database.kv.put({ key: KEY, value: Object.fromEntries(kept) });
}

/** The code the server already answered for a document, or null. */
export async function receivedCode(id: string, database: PosDatabase = db): Promise<string | null> {
  return (await readCodes(database))[id] ?? null;
}
