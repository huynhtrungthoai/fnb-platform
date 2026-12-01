import type { SyncCommand } from '@fnb/contract';

/**
 * Where a command stands on the device:
 * `pending` waits to be sent; `in_flight` is being sent; `waiting_retry` failed for a system
 * reason and waits until `nextAttemptAt`; `done` was accepted (maybe flagged); `failed` was
 * rejected for good and stays until a manager deals with it (04).
 */
export type OutboxStatus = 'pending' | 'in_flight' | 'waiting_retry' | 'done' | 'failed';

/** A command in the outbox with its delivery state. */
export interface OutboxEntry extends SyncCommand {
  status: OutboxStatus;
  /** Sends that ended in a system error or a `retry` outcome. */
  attempts: number;
  nextAttemptAt: string | null;
  lastErrorCode: string | null;
  /** Accepted but marked for review by the server. */
  isFlagged: boolean;
}

/** An entry before the storage numbers it. */
export type NewOutboxEntry = Omit<OutboxEntry, 'seq'>;

/**
 * Persistent storage of the outbox. POS web implements it on Dexie (M3-17), POS Android on
 * SQLite; both must pass `outboxStorageContract`. Every method returns copies: changing a
 * returned entry never changes what is stored.
 */
export interface OutboxStorage {
  /**
   * Stores a new entry with the next `seq` (last one + 1, never reused, also after pruning),
   * in one atomic step so concurrent appends never share a number.
   */
  append(entry: NewOutboxEntry): Promise<OutboxEntry>;
  /** The entry with this id, or null. */
  get(id: string): Promise<OutboxEntry | null>;
  /** Replaces a stored entry with the same id; its `seq` does not change. */
  put(entry: OutboxEntry): Promise<void>;
  /** Every entry not `done`, by ascending `seq`. */
  listOpen(): Promise<OutboxEntry[]>;
  /** Number of `done` entries flagged by the server and still stored. */
  countFlagged(): Promise<number>;
  /** Highest `seq` handed out so far; 0 before the first. */
  lastSeq(): Promise<number>;
  /**
   * Raises the counter so the next `seq` is above `seq`; never lowers it. Used when the server
   * reports the last number it holds for a device whose data was wiped (04).
   */
  ensureSeqAtLeast(seq: number): Promise<void>;
  /** Deletes `done` entries with `seq` up to the given one; returns how many. */
  pruneDone(uptoSeq: number): Promise<number>;
}
