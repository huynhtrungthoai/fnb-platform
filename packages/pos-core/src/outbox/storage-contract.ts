import type { NewOutboxEntry, OutboxEntry, OutboxStorage } from './types.js';

/** One behaviour every `OutboxStorage` must have. */
export interface OutboxStorageContractCase {
  name: string;
  /** Throws when the storage misbehaves. Each case gets a fresh, empty storage. */
  run(storage: OutboxStorage): Promise<void>;
}

function fail(message: string): never {
  throw new Error(`OutboxStorage contract: ${message}`);
}

function equal(actual: unknown, expected: unknown, what: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    fail(`${what}: expected ${e}, received ${a}`);
  }
}

let counter = 0;

/** A new entry with a unique id; ids are valid UUID v7 strings. */
export function sampleOutboxEntry(patch: Partial<NewOutboxEntry> = {}): NewOutboxEntry {
  counter += 1;
  return {
    id: `00000000-0000-7000-8000-${String(counter).padStart(12, '0')}`,
    type: 'order.create',
    aggregateId: null,
    occurredAt: '2026-12-01T05:00:00.000Z',
    catalogVersion: 3,
    calcVersion: 1,
    payload: { lines: [{ quantity: 2, note: 'ít đá' }], total: 58_000 },
    status: 'pending',
    attempts: 0,
    nextAttemptAt: null,
    lastErrorCode: null,
    isFlagged: false,
    ...patch,
  };
}

const done = (entry: OutboxEntry): OutboxEntry => ({ ...entry, status: 'done' });

/**
 * Behaviour shared by every outbox storage (M3-04). Run it against each implementation:
 * `for (const c of outboxStorageContract) it(c.name, async () => c.run(await create()))`.
 * Framework-free so the package carries no test runner.
 */
export const outboxStorageContract: readonly OutboxStorageContractCase[] = [
  {
    name: 'numbers appended entries 1, 2, 3 and reports the last number',
    async run(storage) {
      equal(await storage.lastSeq(), 0, 'lastSeq when empty');
      const seqs = [];
      for (let index = 0; index < 3; index += 1) {
        seqs.push((await storage.append(sampleOutboxEntry())).seq);
      }
      equal(seqs, [1, 2, 3], 'seq of appended entries');
      equal(await storage.lastSeq(), 3, 'lastSeq');
    },
  },
  {
    name: 'gives concurrent appends distinct, consecutive numbers',
    async run(storage) {
      const entries = await Promise.all(
        Array.from({ length: 20 }, () => storage.append(sampleOutboxEntry())),
      );
      const seqs = entries.map((entry) => entry.seq).sort((a, b) => a - b);
      equal(
        seqs,
        Array.from({ length: 20 }, (_, index) => index + 1),
        'concurrent seqs',
      );
    },
  },
  {
    name: 'returns stored entries by id, and null for an unknown id',
    async run(storage) {
      const input = sampleOutboxEntry({ aggregateId: '00000000-0000-7000-8000-00000000aaaa' });
      const stored = await storage.append(input);
      equal(await storage.get(stored.id), { ...input, seq: 1 }, 'get');
      equal(await storage.get('00000000-0000-7000-8000-ffffffffffff'), null, 'unknown id');
    },
  },
  {
    name: 'updates an entry without changing its number',
    async run(storage) {
      const stored = await storage.append(sampleOutboxEntry());
      await storage.put({ ...stored, seq: 99, status: 'waiting_retry', attempts: 2 });
      const read = await storage.get(stored.id);
      equal([read?.seq, read?.status, read?.attempts], [1, 'waiting_retry', 2], 'updated entry');
    },
  },
  {
    name: 'lists open entries by number, leaving out done ones',
    async run(storage) {
      const first = await storage.append(sampleOutboxEntry());
      const second = await storage.append(sampleOutboxEntry());
      const third = await storage.append(sampleOutboxEntry());
      await storage.put({ ...third, status: 'failed' });
      await storage.put({ ...first, status: 'in_flight' });
      await storage.put(done(second));
      const open = await storage.listOpen();
      equal(
        open.map((entry) => [entry.seq, entry.status]),
        [
          [1, 'in_flight'],
          [3, 'failed'],
        ],
        'open entries',
      );
    },
  },
  {
    name: 'counts flagged entries among done ones',
    async run(storage) {
      const first = await storage.append(sampleOutboxEntry());
      const second = await storage.append(sampleOutboxEntry());
      await storage.append(sampleOutboxEntry({ isFlagged: true }));
      await storage.put({ ...done(first), isFlagged: true });
      await storage.put(done(second));
      equal(await storage.countFlagged(), 1, 'flagged count');
    },
  },
  {
    name: 'prunes done entries only, and never reuses a number',
    async run(storage) {
      const first = await storage.append(sampleOutboxEntry());
      const second = await storage.append(sampleOutboxEntry());
      const third = await storage.append(sampleOutboxEntry());
      await storage.put(done(first));
      await storage.put(done(third));
      equal(await storage.pruneDone(2), 1, 'pruned count');
      equal(await storage.get(first.id), null, 'pruned entry');
      equal((await storage.get(second.id))?.seq, 2, 'pending entry kept');
      equal((await storage.get(third.id))?.seq, 3, 'done entry above the limit kept');
      await storage.pruneDone(3);
      equal((await storage.append(sampleOutboxEntry())).seq, 4, 'seq after pruning');
    },
  },
  {
    name: 'raises the counter on request but never lowers it',
    async run(storage) {
      await storage.append(sampleOutboxEntry());
      await storage.ensureSeqAtLeast(41);
      equal((await storage.append(sampleOutboxEntry())).seq, 42, 'seq after raise');
      await storage.ensureSeqAtLeast(5);
      equal((await storage.append(sampleOutboxEntry())).seq, 43, 'seq after lower request');
    },
  },
  {
    name: 'returns copies: changing a returned entry does not change the store',
    async run(storage) {
      const stored = await storage.append(sampleOutboxEntry());
      stored.status = 'done';
      stored.payload.total = 0;
      const read = await storage.get(stored.id);
      if (!read) {
        fail('entry missing after append');
      }
      equal([read.status, read.payload.total], ['pending', 58_000], 'stored entry');
      read.payload.total = 1;
      equal((await storage.get(stored.id))?.payload.total, 58_000, 'stored payload');
    },
  },
];
