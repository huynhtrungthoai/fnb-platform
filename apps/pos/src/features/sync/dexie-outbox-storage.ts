import { z } from 'zod';

import type { PosDatabase } from '../../lib/db';
import type { NewOutboxEntry, OutboxEntry, OutboxStorage } from '@fnb/pos-core';

/** Key of the outbox counter in `kv`: the last `seq` handed out (never lowered). */
const SEQ_KEY = 'outbox-seq';

const outboxEntrySchema = z.object({
  id: z.string(),
  seq: z.number().int().min(1),
  type: z.string(),
  aggregateId: z.string().nullable(),
  occurredAt: z.string(),
  catalogVersion: z.number().int().nullable(),
  calcVersion: z.number().int().nullable(),
  payload: z.record(z.string(), z.unknown()),
  status: z.enum(['pending', 'in_flight', 'waiting_retry', 'done', 'failed']),
  attempts: z.number().int().min(0),
  nextAttemptAt: z.string().nullable(),
  lastErrorCode: z.string().nullable(),
  isFlagged: z.boolean(),
});

/** A stored entry, or null when the row is damaged (it is then left alone, never sent). */
function parseEntry(row: unknown): OutboxEntry | null {
  const parsed = outboxEntrySchema.safeParse(row);
  if (!parsed.success) {
    return null;
  }
  // Same key order as `append` builds (`seq` last), so copies compare equal as JSON.
  const { seq, ...rest } = parsed.data;
  return { ...rest, seq };
}

async function readCounter(database: PosDatabase): Promise<number> {
  const value: unknown = (await database.kv.get(SEQ_KEY))?.value;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/**
 * The outbox storage of POS web on IndexedDB (M3-17). Passes `outboxStorageContract` of
 * `@fnb/pos-core`; `append` takes the next `seq` and stores the entry in one transaction, so two
 * tabs or two quick taps never share a number.
 */
export function createDexieOutboxStorage(database: PosDatabase): OutboxStorage {
  return {
    append(entry: NewOutboxEntry) {
      return database.transaction('rw', database.kv, database.outbox, async () => {
        const seq = (await readCounter(database)) + 1;
        const stored: OutboxEntry = { ...structuredClone(entry), seq };
        await database.outbox.add(stored);
        await database.kv.put({ key: SEQ_KEY, value: seq });
        return structuredClone(stored);
      });
    },
    async get(id) {
      return parseEntry(await database.outbox.get(id));
    },
    async put(entry) {
      await database.transaction('rw', database.outbox, async () => {
        const existing = parseEntry(await database.outbox.get(entry.id));
        if (!existing) {
          throw new Error(`outbox entry ${entry.id} not found`);
        }
        await database.outbox.put({ ...structuredClone(entry), seq: existing.seq });
      });
    },
    async listOpen() {
      const rows = await database.outbox.orderBy('seq').toArray();
      return rows
        .map(parseEntry)
        .filter((entry): entry is OutboxEntry => entry !== null && entry.status !== 'done');
    },
    async countFlagged() {
      const rows = await database.outbox.where('status').equals('done').toArray();
      return rows.map(parseEntry).filter((entry) => entry?.isFlagged === true).length;
    },
    lastSeq() {
      return readCounter(database);
    },
    async ensureSeqAtLeast(seq) {
      await database.transaction('rw', database.kv, async () => {
        if (seq > (await readCounter(database))) {
          await database.kv.put({ key: SEQ_KEY, value: seq });
        }
      });
    },
    pruneDone(uptoSeq) {
      return database.outbox
        .where('status')
        .equals('done')
        .and((row) => row.seq <= uptoSeq)
        .delete();
    },
  };
}
