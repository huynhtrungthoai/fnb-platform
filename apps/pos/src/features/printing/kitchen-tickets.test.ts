import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { printDocumentToText } from '@fnb/pos-core';

import { createPosDatabase } from '../../lib/db';
import { IDS, id, makeSnapshot } from '../../test/fixtures';
import { createDraft } from '../sale/draft-store';
import { renderText } from './escpos';
import {
  kitchenTicketsFor,
  printKitchenTickets,
  printVoidTickets,
  ticketTarget,
} from './kitchen-tickets';
import { createPrintQueue } from './print-queue';

import type { PosDatabase } from '../../lib/db';
import type { LocalOrder } from '../payment/order-history';
import type { PrintJob } from './print-queue';
import type { Printer } from './printer-store';
import type { KitchenStation, OrderLine } from '@fnb/contract';

const HOT = id(700);
const BAR = id(701);

const station = (
  stationId: string,
  vi: string,
  patch: Partial<KitchenStation> = {},
): KitchenStation => ({
  id: stationId,
  branchId: IDS.branch,
  name: { vi },
  receiveMode: 'printer',
  warnMinutes: 8,
  overdueMinutes: 12,
  sortOrder: stationId === HOT ? 0 : 1,
  isActive: true,
  updatedAt: '2026-12-04T00:00:00.000Z',
  ...patch,
});

const snapshot = (barMode: KitchenStation['receiveMode'] = 'printer') =>
  makeSnapshot({
    kitchen: {
      stations: [station(HOT, 'Bếp nóng'), station(BAR, 'Bar', { receiveMode: barMode })],
      routes: [
        { stationId: HOT, categoryId: IDS.category, productId: null },
        { stationId: BAR, categoryId: IDS.drinks, productId: null },
      ],
    },
  });

const printer = (printerId: string, patch: Partial<Printer>): Printer => ({
  id: printerId,
  name: printerId,
  connection: 'preview',
  address: null,
  paper: 'k57',
  renderMode: 'text',
  charsPerLine: null,
  roles: [],
  isFallback: false,
  stationIds: [],
  fallbackStationIds: [],
  hasDrawer: false,
  ...patch,
});

const line = (
  lineId: string,
  productId: string,
  vi: string,
  patch: Partial<OrderLine> = {},
): OrderLine => ({
  id: lineId,
  productId,
  variantId: null,
  name: { vi },
  variantName: null,
  unitPrice: 30_000,
  modifiers: [],
  quantity: 1,
  note: null,
  taxRatePercent: null,
  discount: null,
  status: 'pending',
  ...patch,
});

const LINES = [
  line('l1', IDS.hotdog, 'Hotdog phô mai', { quantity: 2, note: 'Không hành' }),
  line('l2', IDS.tea, 'Trà đào'),
  line('l3', IDS.hotdog, 'Hotdog bỏ', { status: 'voided' }),
];

function order(patch: Partial<LocalOrder> = {}): LocalOrder {
  return {
    ...createDraft('takeaway'),
    id: id(500),
    cart: { lines: LINES, note: null },
    invoiceNumber: 'Q1-P01-000007',
    payments: [],
    refunds: [],
    total: 90_000,
    queueNumber: 7,
    queuePrefix: 'P01',
    cashierName: 'Nguyễn Lan',
    cashSessionId: null,
    businessDate: '2026-12-04',
    paidAt: '2026-12-04T05:00:00.000Z',
    reprintCount: 0,
    kitchenTickets: kitchenTicketsFor(LINES, snapshot()),
    kitchenReprintCount: 0,
    ...patch,
  };
}

let database: PosDatabase;
let counter = 0;

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`kitchen-tickets-${counter}`);
});

afterEach(async () => {
  await database.delete();
});

describe('kitchen tickets on the POS (M4-14, D-63)', () => {
  it('splits the live lines of an order per station by the snapshot routing', () => {
    const tickets = kitchenTicketsFor(LINES, snapshot());
    expect(tickets.map((ticket) => [ticket.stationId, ticket.itemIds])).toEqual([
      [HOT, ['l1']],
      [BAR, ['l2']],
    ]);
    expect(new Set(tickets.map((ticket) => ticket.id)).size).toBe(2);
    expect(kitchenTicketsFor(LINES, makeSnapshot())).toEqual([]);
  });

  it('prints a paper station on its printer, a screen station only on its fallback offline', () => {
    const main = printer('main', { stationIds: [HOT] });
    const spare = printer('spare', { fallbackStationIds: [HOT, BAR] });
    const hot = station(HOT, 'Bếp nóng');
    const bar = station(BAR, 'Bar', { receiveMode: 'screen' });
    expect(ticketTarget(hot, [main, spare], false)).toEqual({ printer: main, fallback: spare });
    expect(ticketTarget(hot, [spare], false)).toEqual({ printer: spare, fallback: null });
    expect(ticketTarget(hot, [], false)).toBe('missing');
    expect(ticketTarget(bar, [main, spare], false)).toBeNull();
    expect(ticketTarget(bar, [main, spare], true)).toEqual({ printer: spare, fallback: null });
    expect(ticketTarget(bar, [main], true)).toBe('missing');
    expect(ticketTarget(undefined, [main], false)).toBeNull();
  });

  it('queues one ticket per paper station with the number, note and fallback', async () => {
    type Job = Parameters<ReturnType<typeof createPrintQueue>['enqueue']>[0];
    const queued: Job[] = [];
    const queue = {
      enqueue: (job: Job): Promise<PrintJob> => {
        queued.push(job);
        return Promise.resolve({
          id: String(queued.length),
          printerId: job.printerId,
          kind: job.kind,
          document: job.document,
          openDrawer: false,
          fallbackPrinterId: job.fallbackPrinterId ?? null,
          status: 'queued',
          attempts: 0,
          lastError: null,
          createdAt: '2026-12-04T05:00:00.000Z',
        });
      },
    };
    const printers = [
      printer('hot', { stationIds: [HOT] }),
      printer('spare', { fallbackStationIds: [HOT] }),
    ];
    const result = await printKitchenTickets(order(), {
      snapshot: snapshot(),
      isOffline: false,
      printers,
      queue,
    });
    expect(result).toEqual({ printed: ['Bếp nóng'], missing: ['Bar'] });
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      printerId: 'hot',
      kind: 'kitchen',
      fallbackPrinterId: 'spare',
    });
    const first = queued[0]?.document;
    const text = first ? printDocumentToText(first) : '';
    expect(text).toContain('BẾP NÓNG');
    expect(text).toContain('# P 0 1 - 0 0 7');
    expect(text).toContain('K h ô n g   h à n h');

    const voids = await printVoidTickets(order(), [{ lineId: 'l1', quantity: 1 }], {
      snapshot: snapshot(),
      isOffline: false,
      printers,
      queue,
    });
    expect(voids.printed).toEqual(['Bếp nóng']);
    expect(queued[1]?.kind).toBe('kitchen_void');
  });

  it('moves a kitchen ticket to the station fallback once the main printer keeps failing', async () => {
    const sent: string[] = [];
    const printers = [printer('hot', { stationIds: [HOT] }), printer('spare', {})];
    const queue = createPrintQueue({
      database,
      getPrinters: () => printers,
      render: (doc) => renderText(doc),
      transportFor: (item) => ({
        connection: item.connection,
        connect: () => Promise.resolve(),
        send: () => {
          if (item.id === 'hot') {
            return Promise.reject(new Error('paper out'));
          }
          sent.push(item.id);
          return Promise.resolve();
        },
      }),
    });
    await queue.enqueue({
      printerId: 'hot',
      kind: 'kitchen',
      document: { paper: 'k57', charsPerLine: 32, copies: 1, blocks: [] },
      fallbackPrinterId: 'spare',
    });
    await queue.run();
    expect(sent).toEqual(['spare']);
    expect(await queue.list()).toEqual([]);
  });
});
