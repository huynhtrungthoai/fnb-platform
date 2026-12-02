import { Dexie } from 'dexie';

import type { OutboxEntry } from '@fnb/pos-core';
import type { EntityTable } from 'dexie';

/** A value kept under a fixed key (device registration, counters, the device key). */
export interface KeyValueRow {
  key: string;
  value: unknown;
}

/**
 * The POS local database (04: Dexie on the web). Everything read back from it is untrusted and
 * parsed with Zod by the module that owns the row (docs/code-style.md section 3).
 */
export type PosDatabase = Dexie & {
  kv: EntityTable<KeyValueRow, 'key'>;
  /** Outbox commands (SYNC-03); `seq` is unique and given by `createDexieOutboxStorage`. */
  outbox: EntityTable<OutboxEntry, 'id'>;
  /** Parked drafts (POS-05), parsed with `draftOrderSchema` when read. */
  drafts: EntityTable<{ id: string; updatedAt: string }, 'id'>;
  /** Orders paid on this device (POS-40, 41), parsed with `localOrderSchema` when read. */
  orders: EntityTable<{ id: string; paidAt: string }, 'id'>;
  /** Local print queue (PRINT-06), parsed with `printJobSchema` when read. */
  printJobs: EntityTable<
    { id: string; status: string; createdAt: string; [field: string]: unknown },
    'id'
  >;
};

/** Name of the database in the browser. */
export const POS_DB_NAME = 'fnb-pos';

/** Opens (and creates on first use) the local database; tests pass their own name. */
export function createPosDatabase(name: string = POS_DB_NAME): PosDatabase {
  const db = new Dexie(name) as PosDatabase;
  db.version(1).stores({
    kv: 'key',
    outbox: 'id, &seq, status',
  });
  db.version(2).stores({ drafts: 'id, updatedAt' });
  db.version(3).stores({ orders: 'id, paidAt, cashSessionId' });
  db.version(4).stores({ printJobs: 'id, status, createdAt' });
  return db;
}

/** The database of the running app. */
export const db = createPosDatabase();
