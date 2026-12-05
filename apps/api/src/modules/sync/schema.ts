import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { branchId, timestamps, timestamptz } from '../../db/columns.js';
import { branches } from '../branches/schema.js';
import { devices } from '../devices/schema.js';

import type { SyncOutcome } from '@fnb/contract';

/**
 * Every command a device pushed (SYNC-07): the id is the idempotency key, so a command sent
 * twice is answered from here and applied once. `retry` rows are tried again when the command
 * comes back.
 */
export const syncCommands = pgTable(
  'sync_commands',
  {
    id: uuid('id').primaryKey(),
    branchId: branchId().references(() => branches.id),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id),
    seq: integer('seq').notNull(),
    type: text('type').notNull(),
    aggregateId: uuid('aggregate_id'),
    /** Staff member who made the change on the device. */
    actorUserId: uuid('actor_user_id'),
    occurredAt: timestamptz('occurred_at').notNull(),
    receivedAt: timestamptz('received_at').notNull().defaultNow(),
    catalogVersion: integer('catalog_version'),
    calcVersion: integer('calc_version'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    outcome: text('outcome').$type<SyncOutcome>().notNull(),
    errorCode: text('error_code'),
    /** Data problems of a `flagged` command, for the control report. */
    flags: jsonb('flags').$type<string[]>().notNull().default([]),
    /** Code the command's document got (M3-41), answered again when the command comes back. */
    documentCode: text('document_code'),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('sync_commands_device_seq_unique').on(table.deviceId, table.seq),
    index('sync_commands_aggregate_idx').on(table.aggregateId),
    // RPT-34 lists the flagged commands of a branch.
    index('sync_commands_flagged_idx')
      .on(table.branchId, table.occurredAt)
      .where(sql`${table.outcome} = 'flagged'`),
    check(
      'sync_commands_outcome',
      sql`${table.outcome} in ('accepted', 'flagged', 'rejected', 'retry')`,
    ),
  ],
);

/**
 * Sync progress of a device: `contiguous_seq` is the highest number such that every command up
 * to it has a final answer. A cashier session closed at `last_seq` becomes approvable once this
 * reaches it (14).
 */
export const deviceSyncStates = pgTable('device_sync_states', {
  deviceId: uuid('device_id')
    .primaryKey()
    .references(() => devices.id),
  branchId: branchId().references(() => branches.id),
  contiguousSeq: integer('contiguous_seq').notNull().default(0),
  lastPushAt: timestamptz('last_push_at'),
  ...timestamps(),
});
