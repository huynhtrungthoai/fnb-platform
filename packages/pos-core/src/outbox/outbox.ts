import { uuidv7 } from '@fnb/utils';

import { DEFAULT_RETRY_POLICY, getRetryDelay } from './retry.js';

import type { RetryPolicy } from './retry.js';
import type { OutboxEntry, OutboxStorage } from './types.js';
import type { SyncCommand, SyncCommandResult } from '@fnb/contract';

/** A write to record (SYNC-03). */
export interface EnqueueInput {
  type: string;
  aggregateId: string | null;
  payload: Record<string, unknown>;
  catalogVersion?: number | null;
  calcVersion?: number | null;
  /** Defaults to the outbox clock. */
  occurredAt?: Date;
}

/** Counts shown by the sync status (SYNC-05). */
export interface OutboxStats {
  /** Waiting to be accepted: pending, being sent or waiting to retry. */
  waiting: number;
  /** Refused for good; a manager must look at them. */
  failed: number;
  /** Accepted but marked for review, until pruned. */
  flagged: number;
  lastSeq: number;
}

/** What the outbox depends on; everything but `storage` has a default. */
export interface OutboxOptions {
  storage: OutboxStorage;
  now?: () => Date;
  createId?: () => string;
  retryPolicy?: RetryPolicy;
  random?: () => number;
}

/** Error code given to commands of a push that failed as a whole (no network, 5xx). */
export const NETWORK_ERROR = 'NETWORK_ERROR';

/** Error code given to a sent command the server did not answer for. */
export const MISSING_RESULT = 'MISSING_RESULT';

function toCommand(entry: OutboxEntry): SyncCommand {
  return {
    id: entry.id,
    seq: entry.seq,
    type: entry.type,
    aggregateId: entry.aggregateId,
    occurredAt: entry.occurredAt,
    catalogVersion: entry.catalogVersion,
    calcVersion: entry.calcVersion,
    payload: entry.payload,
  };
}

/**
 * The POS outbox (SYNC-03, SYNC-04, 04 "Quy tắc khi đồng bộ"). Every write is stored first with
 * an idempotency key and a device `seq`, then pushed in `seq` order. A command that failed for a
 * system reason holds back the later commands of the same order (aggregate) until it goes
 * through; other orders keep moving. Commands refused for good stay as `failed` and never block.
 */
export class Outbox {
  private readonly storage: OutboxStorage;
  private readonly now: () => Date;
  private readonly createId: () => string;
  private readonly retryPolicy: RetryPolicy;
  private readonly random: () => number;

  constructor(options: OutboxOptions) {
    this.storage = options.storage;
    this.now = options.now ?? (() => new Date());
    this.createId = options.createId ?? (() => uuidv7());
    this.retryPolicy = options.retryPolicy ?? DEFAULT_RETRY_POLICY;
    this.random = options.random ?? Math.random;
  }

  /** Records a write; it is stored before this resolves, so it survives a reload. */
  async enqueue(input: EnqueueInput): Promise<OutboxEntry> {
    return this.storage.append({
      id: this.createId(),
      type: input.type,
      aggregateId: input.aggregateId,
      occurredAt: (input.occurredAt ?? this.now()).toISOString(),
      catalogVersion: input.catalogVersion ?? null,
      calcVersion: input.calcVersion ?? null,
      payload: input.payload,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: null,
      lastErrorCode: null,
      isFlagged: false,
    });
  }

  /**
   * After a reload, commands left `in_flight` may or may not have reached the server; they go
   * back to `pending` and are sent again, which the idempotency key makes safe.
   */
  async recover(): Promise<number> {
    const stuck = (await this.storage.listOpen()).filter((entry) => entry.status === 'in_flight');
    for (const entry of stuck) {
      await this.storage.put({ ...entry, status: 'pending' });
    }
    return stuck.length;
  }

  /**
   * Picks the commands to push now, in `seq` order, and marks them `in_flight`. A command is
   * held back while an earlier command of the same aggregate is in flight or waiting to retry.
   */
  async takeBatch(limit = 50): Promise<SyncCommand[]> {
    const now = this.now().getTime();
    const blocked = new Set<string>();
    const batch: OutboxEntry[] = [];

    for (const entry of await this.storage.listOpen()) {
      if (batch.length >= limit) {
        break;
      }
      const key = entry.aggregateId;
      const isDue =
        entry.status === 'pending' ||
        (entry.status === 'waiting_retry' && new Date(entry.nextAttemptAt ?? 0).getTime() <= now);
      if (entry.status === 'failed') {
        continue;
      }
      if (!isDue || (key !== null && blocked.has(key))) {
        if (key !== null) {
          blocked.add(key);
        }
        continue;
      }
      batch.push(entry);
    }

    for (const entry of batch) {
      await this.storage.put({ ...entry, status: 'in_flight' });
    }
    return batch.map(toCommand);
  }

  /**
   * Records the server's answer to a push. Commands sent but missing from the answer are
   * treated as a system error and retried.
   */
  async applyResults(
    sentIds: readonly string[],
    results: readonly SyncCommandResult[],
  ): Promise<void> {
    const byId = new Map(results.map((result) => [result.id, result]));
    for (const id of sentIds) {
      const entry = await this.storage.get(id);
      if (entry?.status !== 'in_flight') {
        continue;
      }
      const result = byId.get(id);
      const outcome = result?.outcome ?? 'retry';
      const errorCode = result ? result.errorCode : MISSING_RESULT;
      switch (outcome) {
        case 'accepted':
          await this.storage.put({ ...entry, status: 'done', lastErrorCode: null });
          break;
        case 'flagged':
          await this.storage.put({
            ...entry,
            status: 'done',
            isFlagged: true,
            lastErrorCode: errorCode,
          });
          break;
        case 'rejected':
          await this.storage.put({ ...entry, status: 'failed', lastErrorCode: errorCode });
          break;
        case 'retry':
          await this.scheduleRetry(entry, errorCode ?? MISSING_RESULT);
          break;
      }
    }
  }

  /** The whole push failed (no network, timeout, 5xx): every command of it waits to retry. */
  async failBatch(sentIds: readonly string[], errorCode: string = NETWORK_ERROR): Promise<void> {
    for (const id of sentIds) {
      const entry = await this.storage.get(id);
      if (entry?.status === 'in_flight') {
        await this.scheduleRetry(entry, errorCode);
      }
    }
  }

  /** A manager sends a refused command again (04: "quản lý xem và xử lý tay"). */
  async retryFailed(id: string): Promise<boolean> {
    const entry = await this.storage.get(id);
    if (entry?.status !== 'failed') {
      return false;
    }
    await this.storage.put({ ...entry, status: 'pending', nextAttemptAt: null });
    return true;
  }

  /** The earliest moment a waiting command becomes due, to schedule the next push; null if none. */
  async nextAttemptAt(): Promise<Date | null> {
    const times = (await this.storage.listOpen())
      .filter((entry) => entry.status === 'waiting_retry' && entry.nextAttemptAt !== null)
      .map((entry) => new Date(entry.nextAttemptAt ?? 0).getTime());
    return times.length > 0 ? new Date(Math.min(...times)) : null;
  }

  /** Counts for the sync status bar (SYNC-05). */
  async getStats(): Promise<OutboxStats> {
    const open = await this.storage.listOpen();
    const failed = open.filter((entry) => entry.status === 'failed').length;
    return {
      waiting: open.length - failed,
      failed,
      flagged: await this.storage.countFlagged(),
      lastSeq: await this.storage.lastSeq(),
    };
  }

  /** Deletes accepted commands; `seq` keeps counting from where it was. */
  async prune(): Promise<number> {
    return this.storage.pruneDone(await this.storage.lastSeq());
  }

  private async scheduleRetry(entry: OutboxEntry, errorCode: string): Promise<void> {
    const attempts = entry.attempts + 1;
    const delay = getRetryDelay(attempts, this.retryPolicy, this.random);
    await this.storage.put({
      ...entry,
      status: 'waiting_retry',
      attempts,
      nextAttemptAt: new Date(this.now().getTime() + delay).toISOString(),
      lastErrorCode: errorCode,
    });
  }
}
