import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPosDatabase } from '../../lib/db';
import { createFakeApi, tokens } from '../../test/fake-api';
import { IDS, makeSnapshot } from '../../test/fixtures';
import { nextInvoiceNumber } from './counters';
import { createSyncEngine } from './sync-engine';

import type { PosDatabase } from '../../lib/db';
import type { FakeHandler } from '../../test/fake-api';
import type { SyncCommand } from '@fnb/contract';

let database: PosDatabase;
let counter = 0;
const NOW = new Date('2026-12-02T03:00:00.000Z');

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`sync-engine-${counter}`);
});

const engines: { stop: () => void; push: () => Promise<void> }[] = [];

afterEach(async () => {
  for (const engine of engines.splice(0)) {
    await engine.push();
    engine.stop();
  }
  await database.delete();
});

function engineWith(handler: FakeHandler, signedIn = true) {
  const fake = createFakeApi(handler);
  if (signedIn) {
    fake.api.http.tokenStore.set(tokens());
  }
  const engine = createSyncEngine({ api: fake.api, database, now: () => NOW });
  engines.push(engine);
  return { ...fake, engine };
}

const discard = { actorUserId: IDS.cashier, approval: null };

function commandsOf(body: unknown): SyncCommand[] {
  return (body as { commands: SyncCommand[] }).commands;
}

describe('sync engine', () => {
  it('pushes outbox commands in seq order and forgets accepted ones', async () => {
    const { engine, requests } = engineWith((request) => ({
      status: 200,
      body: {
        data: {
          results: commandsOf(request.body).map((command) => ({
            id: command.id,
            outcome: 'accepted',
            errorCode: null,
          })),
          contiguousSeq: 2,
        },
      },
    }));
    await engine.enqueue('order.discard', IDS.hotdog, discard);
    await engine.enqueue('order.discard', IDS.burger, discard);
    await engine.push();
    const sent = requests.flatMap((request) => commandsOf(request.body));
    expect(sent.map((command) => command.seq)).toEqual([1, 2]);
    expect(sent[0]).toMatchObject({ type: 'order.discard', aggregateId: IDS.hotdog });
    expect(engine.state.get()).toMatchObject({ waiting: 0, failed: 0, lastSeq: 2 });
    expect(await database.outbox.count()).toBe(0);
  });

  it('keeps commands to retry when the API cannot be reached', async () => {
    const { engine } = engineWith(() => null);
    await engine.enqueue('order.discard', IDS.hotdog, discard);
    await engine.push();
    const [entry] = await engine.listOpen();
    expect(entry).toMatchObject({ status: 'waiting_retry', lastErrorCode: 'NETWORK_ERROR' });
    expect(engine.state.get().waiting).toBe(1);
  });

  it('keeps refused commands for a manager and sends them again on request', async () => {
    let outcome = 'rejected';
    const { engine } = engineWith((request) => ({
      status: 200,
      body: {
        data: {
          results: commandsOf(request.body).map((command) => ({
            id: command.id,
            outcome,
            errorCode: outcome === 'rejected' ? 'VALIDATION_FAILED' : null,
          })),
          contiguousSeq: 1,
        },
      },
    }));
    const entry = await engine.enqueue('order.discard', IDS.hotdog, discard);
    await engine.push();
    expect(engine.state.get().failed).toBe(1);
    outcome = 'accepted';
    expect(await engine.retryFailed(entry.id)).toBe(true);
    await engine.push();
    expect(engine.state.get()).toMatchObject({ failed: 0, waiting: 0 });
  });

  it('waits for an online sign-in before pushing', async () => {
    const { engine, requests } = engineWith(() => null, false);
    await engine.enqueue('order.discard', IDS.hotdog, discard);
    await engine.push();
    expect(requests).toHaveLength(0);
    expect(engine.state.get().needsOnlineSignIn).toBe(true);
  });

  it('takes the device counters back from the snapshot', async () => {
    const { engine } = engineWith(() => null);
    await engine.restoreCounters(
      makeSnapshot({ counters: { lastSeq: 40, lastInvoiceNumber: 122 } }),
    );
    expect(await nextInvoiceNumber('Q1-P01', database)).toBe('Q1-P01-000123');
    const entry = await engine.enqueue('order.discard', IDS.hotdog, discard);
    expect(entry.seq).toBe(41);
  });
});
