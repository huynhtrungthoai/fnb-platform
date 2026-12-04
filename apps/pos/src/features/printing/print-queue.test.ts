import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPosDatabase } from '../../lib/db';
import { ESC_POS, renderText } from './escpos';
import { createPrintQueue, PRINT_MAX_ATTEMPTS } from './print-queue';
import { TransportError } from './transport';

import type { PosDatabase } from '../../lib/db';
import type { Printer } from './printer-store';
import type { PrintTransport } from './transport';
import type { PrintDocument } from '@fnb/pos-core';

let database: PosDatabase;
let counter = 0;

const printer = (patch: Partial<Printer>): Printer => ({
  id: 'p1',
  name: 'Quầy',
  connection: 'preview',
  address: null,
  paper: 'k80',
  renderMode: 'text',
  charsPerLine: null,
  roles: ['bill'],
  isFallback: false,
  stationIds: [],
  fallbackStationIds: [],
  hasDrawer: true,
  ...patch,
});

const document: PrintDocument = {
  paper: 'k80',
  charsPerLine: 48,
  copies: 1,
  blocks: [{ type: 'line', text: 'Hoá đơn', align: 'left', size: 'normal', bold: false }],
};

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`print-queue-${counter}`);
});

afterEach(async () => {
  await database.delete();
});

function setup(printers: Printer[], send: (printerId: string, bytes: Uint8Array) => Promise<void>) {
  return createPrintQueue({
    database,
    getPrinters: () => printers,
    render: (doc) => renderText(doc),
    transportFor: (item): PrintTransport => ({
      connection: item.connection,
      connect: () => Promise.resolve(),
      send: (bytes) => send(item.id, bytes),
    }),
  });
}

describe('print queue (PRINT-06, 07, 18)', () => {
  it('prints a stored job, opens the drawer with it and forgets it once printed', async () => {
    const sent: Uint8Array[] = [];
    const queue = setup([printer({})], (_id, bytes) => {
      sent.push(bytes);
      return Promise.resolve();
    });
    await queue.enqueue({ printerId: 'p1', kind: 'bill', document, openDrawer: true });
    await queue.run();
    expect(sent).toHaveLength(1);
    expect(Array.from(sent[0] ?? []).slice(-ESC_POS.openDrawer.length)).toEqual([
      ...ESC_POS.openDrawer,
    ]);
    expect(await queue.list()).toEqual([]);
    expect(queue.state.get()).toEqual({ queued: 0, failed: 0, kitchenFailed: 0 });
  });

  it('retries a failing printer, then keeps the job failed until moved to the fallback', async () => {
    let calls = 0;
    const queue = setup([printer({}), printer({ id: 'p2', isFallback: true })], (id) => {
      calls += 1;
      return id === 'p1' ? Promise.reject(new TransportError('send_failed')) : Promise.resolve();
    });
    const job = await queue.enqueue({ printerId: 'p1', kind: 'bill', document });
    await queue.run();
    expect(calls).toBe(PRINT_MAX_ATTEMPTS);
    expect((await queue.list())[0]).toMatchObject({ status: 'failed', lastError: 'send_failed' });
    expect(queue.state.get().failed).toBe(1);
    await queue.retry(job.id, 'p2');
    await queue.run();
    expect(await queue.list()).toEqual([]);
  });

  it('does not loop on a transport that is not supported yet (TODO(M3-00))', async () => {
    let calls = 0;
    const queue = setup([printer({ connection: 'lan' })], () => {
      calls += 1;
      return Promise.reject(new TransportError('not_supported'));
    });
    await queue.enqueue({ printerId: 'p1', kind: 'test', document });
    await queue.run();
    expect(calls).toBe(1);
    expect((await queue.list())[0]).toMatchObject({ status: 'failed', lastError: 'not_supported' });
  });

  it('sends jobs left printing again after a reload', async () => {
    const queue = setup([printer({})], () => Promise.resolve());
    await database.printJobs.add({
      id: 'j1',
      printerId: 'p1',
      kind: 'bill',
      document,
      openDrawer: false,
      status: 'printing',
      attempts: 0,
      lastError: null,
      createdAt: '2026-12-02T03:00:00.000Z',
    });
    await queue.recover();
    await queue.run();
    expect(await queue.list()).toEqual([]);
  });
});
