import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { primaryId, timestamps, timestamptz } from '../../db/columns.js';

/**
 * Messages the API sends to the outside channels (D-33, M7-07): one row per message, written
 * before it is queued and updated by the delivery job. `dedupe_key` makes a message exactly once
 * (the end-of-day report of a branch and day, a flagged refund…). Owned by `notifications`.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: primaryId(),
    /** Branch the message is about; null for system-wide messages (failed jobs, locked accounts). */
    branchId: uuid('branch_id'),
    /** What happened: `daily_report`, `cash_difference`, `refund_flagged`… */
    kind: text('kind').notNull(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    /** Facts the message is written from at send time, in the receiving channel's language. */
    params: jsonb('params').$type<unknown>().notNull(),
    status: text('status').notNull().default('pending'),
    /** Channels the message went out on (`discord`; `push` later). */
    channels: jsonb('channels').$type<string[]>().notNull().default([]),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    sentAt: timestamptz('sent_at'),
    ...timestamps(),
  },
  (table) => [
    check('notifications_status', sql`${table.status} in ('pending', 'sent', 'skipped', 'failed')`),
    // The sweep picks up rows left pending by a crash between insert and queue.
    index('notifications_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    index('notifications_branch_idx').on(table.branchId, table.createdAt),
  ],
);
