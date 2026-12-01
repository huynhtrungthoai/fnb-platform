import { describe, expect, it } from 'vitest';

import { id } from '../test/menu-fixture.js';
import { createMemoryOutboxStorage } from './memory-storage.js';
import { Outbox } from './outbox.js';
import { sampleOutboxEntry } from './storage-contract.js';

describe('Outbox ordering', () => {
  it('keeps each order in seq order across retries while orders interleave', async () => {
    let clock = new Date('2026-12-01T05:00:00.000Z');
    let next = 0;
    const outbox = new Outbox({
      storage: createMemoryOutboxStorage(),
      now: () => clock,
      createId: () => id((next += 1)),
      random: () => 0,
    });
    const orders = [id(900), id(901), id(902)];
    for (let index = 0; index < 9; index += 1) {
      await outbox.enqueue({
        type: 'order.update',
        aggregateId: orders[index % 3] ?? null,
        payload: { index },
      });
    }
    const delivered: number[] = [];
    // The server fails the first command of order 901 twice, everything else goes through.
    let failures = 2;
    for (let round = 0; round < 10; round += 1) {
      const batch = await outbox.takeBatch(4);
      // The server keeps an aggregate in order: after a `retry`, later commands of the same
      // aggregate in the batch are answered `retry` too (syncOutcomeSchema).
      const stalled = new Set<string | null>();
      const results = batch.map((command) => {
        if ((command.seq === 2 && failures > 0) || stalled.has(command.aggregateId)) {
          failures -= command.seq === 2 ? 1 : 0;
          stalled.add(command.aggregateId);
          return { id: command.id, outcome: 'retry' as const, errorCode: 'INTERNAL_ERROR' };
        }
        delivered.push(command.seq);
        return { id: command.id, outcome: 'accepted' as const, errorCode: null };
      });
      await outbox.applyResults(
        batch.map((command) => command.id),
        results,
      );
      clock = new Date(clock.getTime() + 60_000);
    }
    expect([...delivered].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const order901 = delivered.filter((seq) => seq % 3 === 2);
    expect(order901).toEqual([2, 5, 8]);
    expect(await outbox.getStats()).toEqual({ waiting: 0, failed: 0, flagged: 0, lastSeq: 9 });
  });

  it('respects the batch limit even when entries are blocked', async () => {
    const outbox = new Outbox({ storage: createMemoryOutboxStorage() });
    for (let index = 0; index < 3; index += 1) {
      await outbox.enqueue({ type: 'cash.pay_out', aggregateId: null, payload: {} });
    }
    expect(await outbox.takeBatch(0)).toEqual([]);
    expect(await outbox.takeBatch(2)).toHaveLength(2);
    expect(await outbox.getStats()).toMatchObject({ waiting: 3 });
  });

  it('reports no next attempt when nothing waits', async () => {
    const outbox = new Outbox({ storage: createMemoryOutboxStorage() });
    expect(await outbox.nextAttemptAt()).toBeNull();
  });

  it('refuses to update an entry that was never stored', async () => {
    const storage = createMemoryOutboxStorage();
    await expect(storage.put({ ...sampleOutboxEntry(), seq: 1 })).rejects.toThrow('not found');
  });
});
