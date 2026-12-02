import { z } from 'zod';

/**
 * One write of a POS device, as kept in its outbox and sent to `/sync/push` (SYNC-03, 04 "Quy
 * tắc khi đồng bộ"). `id` is the idempotency key; `seq` numbers the device's commands from 1
 * without gaps, and the server processes them in that order.
 */
export const syncCommandSchema = z.object({
  id: z.uuid(),
  seq: z.number().int().min(1),
  /** What the command does, for example `order.create`; payloads are defined with M3-14. */
  type: z.string().min(1).max(64),
  /** Order or cash session the command belongs to; commands of one aggregate stay in order. */
  aggregateId: z.uuid().nullable(),
  /** Device clock; the business day is taken from it (04). */
  occurredAt: z.iso.datetime(),
  /** Menu version and pricing rules the device used (12, "Kiểm chứng ở server"). */
  catalogVersion: z.number().int().min(0).nullable(),
  calcVersion: z.number().int().min(1).nullable(),
  payload: z.record(z.string(), z.unknown()),
});

/** One write of a POS device. */
export type SyncCommand = z.infer<typeof syncCommandSchema>;

/**
 * What the server did with one command (04):
 * - `accepted`: done;
 * - `flagged`: done although the data was off (a deleted product…), marked for review;
 * - `rejected`: refused for good (bad format, revoked device); kept on the device for a manager;
 * - `retry`: a system error; the device sends it again later. Once a command gets `retry`, the
 *   later commands of the same aggregate in the push must get `retry` too, so that an order's
 *   commands are never applied out of order (04).
 */
export const syncOutcomeSchema = z.enum(['accepted', 'flagged', 'rejected', 'retry']);

/** What the server did with one command. */
export type SyncOutcome = z.infer<typeof syncOutcomeSchema>;

/** Result of one command of a push. */
export const syncCommandResultSchema = z.object({
  id: z.uuid(),
  outcome: syncOutcomeSchema,
  /** Error code of `flagged`, `rejected` and `retry`. */
  errorCode: z.string().nullable(),
  /**
   * Code the server gave the document the command made (a refund, a session, a pay-in or
   * pay-out; M3-41), so the device can replace its provisional one.
   */
  documentCode: z.string().nullish(),
});

/** Result of one command of a push. */
export type SyncCommandResult = z.infer<typeof syncCommandResultSchema>;

/** Most commands in one push. */
export const SYNC_PUSH_MAX_COMMANDS = 100;

/** Hours a snapshot works offline after the last sync (D-22, 04 "Thời hạn offline"). */
export const SNAPSHOT_TTL_HOURS = 72;

/** Body of `POST /sync/push` (SYNC-04, 07): commands of the calling device, in any order. */
export const syncPushSchema = z.object({
  commands: z.array(syncCommandSchema).min(1).max(SYNC_PUSH_MAX_COMMANDS),
});

/** Body of `POST /sync/push`. */
export type SyncPush = z.infer<typeof syncPushSchema>;

/** Answer of `POST /sync/push`: one result per command, in the order sent. */
export const syncPushResultSchema = z.object({
  results: z.array(syncCommandResultSchema),
  /** Every command of the device up to this `seq` has a final answer. */
  contiguousSeq: z.number().int().min(0),
});

/** Answer of `POST /sync/push`. */
export type SyncPushResult = z.infer<typeof syncPushResultSchema>;
