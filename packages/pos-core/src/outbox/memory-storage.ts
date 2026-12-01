import type { NewOutboxEntry, OutboxEntry, OutboxStorage } from './types.js';

/** Payloads are JSON (they travel to `/sync/push`), so a JSON round trip is a deep copy. */
function clonePayload(payload: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
}

function copy<T extends NewOutboxEntry>(entry: T): T {
  return { ...entry, payload: clonePayload(entry.payload) };
}

/** Outbox storage in memory: for tests, the API and devices without persistence. */
export function createMemoryOutboxStorage(): OutboxStorage {
  const entries = new Map<string, OutboxEntry>();
  let counter = 0;

  return {
    append(entry: NewOutboxEntry) {
      counter += 1;
      const stored: OutboxEntry = { ...copy(entry), seq: counter };
      entries.set(stored.id, stored);
      return Promise.resolve(copy(stored));
    },
    get(id) {
      const entry = entries.get(id);
      return Promise.resolve(entry ? copy(entry) : null);
    },
    put(entry) {
      const existing = entries.get(entry.id);
      if (!existing) {
        return Promise.reject(new Error(`outbox entry ${entry.id} not found`));
      }
      entries.set(entry.id, { ...copy(entry), seq: existing.seq });
      return Promise.resolve();
    },
    listOpen() {
      const open = [...entries.values()]
        .filter((entry) => entry.status !== 'done')
        .sort((a, b) => a.seq - b.seq)
        .map(copy);
      return Promise.resolve(open);
    },
    countFlagged() {
      const flagged = [...entries.values()].filter(
        (entry) => entry.status === 'done' && entry.isFlagged,
      );
      return Promise.resolve(flagged.length);
    },
    lastSeq() {
      return Promise.resolve(counter);
    },
    ensureSeqAtLeast(seq) {
      counter = Math.max(counter, seq);
      return Promise.resolve();
    },
    pruneDone(uptoSeq) {
      let removed = 0;
      for (const [id, entry] of entries) {
        if (entry.status === 'done' && entry.seq <= uptoSeq) {
          entries.delete(id);
          removed += 1;
        }
      }
      return Promise.resolve(removed);
    },
  };
}
