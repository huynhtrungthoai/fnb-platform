import { beforeEach, describe, expect, it } from 'vitest';

import { id } from '../test/menu-fixture.js';
import { createMemoryOutboxStorage } from './memory-storage.js';
import { MISSING_RESULT, NETWORK_ERROR, Outbox } from './outbox.js';
import { getRetryDelay } from './retry.js';

import type { OutboxStorage } from './types.js';
import type { SyncCommandResult } from '@fnb/contract';

const ORDER_A = id(1);
const ORDER_B = id(2);

let clock: Date;
let storage: OutboxStorage;
let outbox: Outbox;
let nextId: number;

beforeEach(() => {
  clock = new Date('2026-12-01T05:00:00.000Z');
  storage = createMemoryOutboxStorage();
  nextId = 100;
  outbox = new Outbox({
    storage,
    now: () => clock,
    createId: () => id((nextId += 1)),
    random: () => 0.5,
  });
});

const later = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

const result = (
  commandId: string,
  outcome: SyncCommandResult['outcome'],
  errorCode: string | null = null,
) => ({
  id: commandId,
  outcome,
  errorCode,
});

async function enqueue(aggregateId: string | null, type = 'order.update') {
  return outbox.enqueue({ type, aggregateId, payload: { n: nextId } });
}

describe('Outbox', () => {
  it('stores commands with an idempotency key, a seq and the device time', async () => {
    const entry = await outbox.enqueue({
      type: 'order.create',
      aggregateId: ORDER_A,
      payload: { total: 58_000 },
      catalogVersion: 7,
      calcVersion: 1,
    });
    expect(entry).toMatchObject({
      id: id(101),
      seq: 1,
      occurredAt: '2026-12-01T05:00:00.000Z',
      catalogVersion: 7,
      calcVersion: 1,
      status: 'pending',
    });
    expect(await outbox.takeBatch()).toEqual([
      {
        id: id(101),
        seq: 1,
        type: 'order.create',
        aggregateId: ORDER_A,
        occurredAt: '2026-12-01T05:00:00.000Z',
        catalogVersion: 7,
        calcVersion: 1,
        payload: { total: 58_000 },
      },
    ]);
  });

  it('sends in seq order, a batch at a time, and never twice while in flight', async () => {
    for (let index = 0; index < 5; index += 1) {
      await enqueue(null);
    }
    expect((await outbox.takeBatch(3)).map((command) => command.seq)).toEqual([1, 2, 3]);
    expect((await outbox.takeBatch(3)).map((command) => command.seq)).toEqual([4, 5]);
    expect(await outbox.takeBatch()).toEqual([]);
  });

  it('marks accepted and flagged commands done, rejected ones failed', async () => {
    const a = await enqueue(ORDER_A);
    const b = await enqueue(ORDER_B);
    const c = await enqueue(null);
    await outbox.takeBatch();
    await outbox.applyResults(
      [a.id, b.id, c.id],
      [
        result(a.id, 'accepted'),
        result(b.id, 'flagged', 'PRODUCT_NOT_FOUND'),
        result(c.id, 'rejected', 'DEVICE_REVOKED'),
      ],
    );
    expect(await storage.get(a.id)).toMatchObject({ status: 'done', isFlagged: false });
    expect(await storage.get(b.id)).toMatchObject({
      status: 'done',
      isFlagged: true,
      lastErrorCode: 'PRODUCT_NOT_FOUND',
    });
    expect(await storage.get(c.id)).toMatchObject({
      status: 'failed',
      lastErrorCode: 'DEVICE_REVOKED',
    });
    expect(await outbox.getStats()).toEqual({ waiting: 0, failed: 1, flagged: 1, lastSeq: 3 });
  });

  it('holds back later commands of an order whose command waits to retry; other orders go', async () => {
    const a1 = await enqueue(ORDER_A);
    const b1 = await enqueue(ORDER_B);
    await outbox.takeBatch();
    await outbox.applyResults(
      [a1.id, b1.id],
      [result(a1.id, 'retry', 'INTERNAL_ERROR'), result(b1.id, 'accepted')],
    );
    const a2 = await enqueue(ORDER_A);
    const b2 = await enqueue(ORDER_B);
    const free = await enqueue(null);

    expect((await outbox.takeBatch()).map((command) => command.id)).toEqual([b2.id, free.id]);
    expect(await storage.get(a1.id)).toMatchObject({
      status: 'waiting_retry',
      attempts: 1,
      lastErrorCode: 'INTERNAL_ERROR',
    });

    // First retry after 2 s × (0.5 + 0.5 × 0.5) = 1.5 s with the fixed random.
    later(1_499);
    expect(await outbox.takeBatch()).toEqual([]);
    later(1);
    expect((await outbox.takeBatch()).map((command) => command.id)).toEqual([a1.id, a2.id]);
  });

  it('does not let a refused command block its order', async () => {
    const a1 = await enqueue(ORDER_A);
    await outbox.takeBatch();
    await outbox.applyResults([a1.id], [result(a1.id, 'rejected', 'VALIDATION_FAILED')]);
    const a2 = await enqueue(ORDER_A);
    expect((await outbox.takeBatch()).map((command) => command.id)).toEqual([a2.id]);
  });

  it('retries a whole failed push with growing delays', async () => {
    const a = await enqueue(ORDER_A);
    await outbox.takeBatch();
    await outbox.failBatch([a.id]);
    expect(await storage.get(a.id)).toMatchObject({
      status: 'waiting_retry',
      attempts: 1,
      lastErrorCode: NETWORK_ERROR,
      nextAttemptAt: '2026-12-01T05:00:01.500Z',
    });
    expect(await outbox.nextAttemptAt()).toEqual(new Date('2026-12-01T05:00:01.500Z'));
    later(1_500);
    await outbox.takeBatch();
    await outbox.failBatch([a.id]);
    expect(await storage.get(a.id)).toMatchObject({
      attempts: 2,
      nextAttemptAt: '2026-12-01T05:00:04.500Z',
    });
  });

  it('retries a sent command the server did not answer for', async () => {
    const a = await enqueue(ORDER_A);
    const b = await enqueue(ORDER_B);
    await outbox.takeBatch();
    await outbox.applyResults([a.id, b.id], [result(a.id, 'accepted')]);
    expect(await storage.get(b.id)).toMatchObject({
      status: 'waiting_retry',
      lastErrorCode: MISSING_RESULT,
    });
  });

  it('sends in-flight commands again after a reload', async () => {
    const a = await enqueue(ORDER_A);
    await outbox.takeBatch();
    const reloaded = new Outbox({ storage, now: () => clock });
    expect(await reloaded.recover()).toBe(1);
    expect((await reloaded.takeBatch()).map((command) => command.id)).toEqual([a.id]);
  });

  it('lets a manager send a refused command again', async () => {
    const a = await enqueue(ORDER_A);
    await outbox.takeBatch();
    await outbox.applyResults([a.id], [result(a.id, 'rejected', 'DEVICE_REVOKED')]);
    expect(await outbox.retryFailed(a.id)).toBe(true);
    expect(await outbox.retryFailed(a.id)).toBe(false);
    expect((await outbox.takeBatch()).map((command) => command.id)).toEqual([a.id]);
  });

  it('prunes accepted commands and keeps counting', async () => {
    const a = await enqueue(ORDER_A);
    await outbox.takeBatch();
    await outbox.applyResults([a.id], [result(a.id, 'accepted')]);
    expect(await outbox.prune()).toBe(1);
    expect((await enqueue(ORDER_A)).seq).toBe(2);
  });

  it('ignores answers for commands that are not in flight', async () => {
    const a = await enqueue(ORDER_A);
    await outbox.applyResults([a.id], [result(a.id, 'accepted')]);
    await outbox.failBatch([a.id]);
    expect(await storage.get(a.id)).toMatchObject({ status: 'pending', attempts: 0 });
  });
});

describe('getRetryDelay', () => {
  it('doubles from 2 s up to 5 minutes, with half of it random', () => {
    expect(getRetryDelay(1, undefined, () => 0)).toBe(1_000);
    expect(getRetryDelay(1, undefined, () => 0.999_999)).toBe(2_000);
    expect(getRetryDelay(3, undefined, () => 0)).toBe(4_000);
    expect(getRetryDelay(20, undefined, () => 0)).toBe(150_000);
    expect(getRetryDelay(200, undefined, () => 1)).toBe(300_000);
  });
});
