import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createMenuIndex } from '@fnb/pos-core';

import { createPosDatabase } from '../../lib/db';
import { networkStore } from '../../lib/network';
import { createFakeApi } from '../../test/fake-api';
import { DEVICE, IDS, makeSnapshot, makeStaff, MENU } from '../../test/fixtures';
import { addSelection, createDraft, draftStore } from '../sale/draft-store';
import { createSyncEngine } from '../sync/sync-engine';
import { getLocalOrder } from './order-history';
import { quickCashAmounts } from './payment-page';
import { paymentFigures, takePayment } from './take-payment';

import type { PosDatabase } from '../../lib/db';
import type { StaffSession } from '../session/session-store';
import type { LocalShift } from '../shift/shift-store';
import type { SyncEngine } from '../sync/sync-engine';

let database: PosDatabase;
let engine: SyncEngine;
let counter = 0;
const menu = createMenuIndex(MENU);
const snapshot = makeSnapshot();
const staff = makeStaff();
const session: StaffSession = {
  userId: staff.userId,
  fullName: staff.fullName,
  roleName: staff.roleName,
  permissions: staff.permissions,
  limits: staff.limits,
  isOffline: false,
  unlockedAt: '2026-12-02T03:00:00.000Z',
};
const shift: LocalShift = {
  id: '00000000-0000-7000-8000-000000000555',
  status: 'open',
  code: null,
  openedAt: '2026-12-02T02:00:00.000Z',
  openedBy: staff.userId,
  openedByName: staff.fullName,
  openingFloat: 500_000,
  movements: [],
  closedAt: null,
  countedAmount: null,
  note: null,
};
const NOW = new Date('2026-12-02T05:00:00.000Z');

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`payment-${counter}`);
  engine = createSyncEngine({ api: createFakeApi(() => null).api, database });
  draftStore.set(createDraft('takeaway'));
  networkStore.set('offline');
});

afterEach(async () => {
  await engine.push();
  engine.stop();
  await database.delete();
  networkStore.set('online');
});

const context = () => ({ snapshot, device: DEVICE, session, shift, engine, database, now: NOW });

function teaAndFish() {
  addSelection(menu, {
    productId: IDS.tea,
    variantId: null,
    modifiers: [],
    quantity: 1,
    note: null,
  });
  addSelection(menu, {
    productId: IDS.fish,
    variantId: null,
    modifiers: [],
    quantity: 1,
    note: null,
    openPrice: 23_300,
  });
  return draftStore.get();
}

describe('payment figures (POS-30, D-46)', () => {
  it('rounds the cash that settles the order up to the branch step', () => {
    const draft = teaAndFish();
    expect(
      paymentFigures(draft, snapshot, { method: 'cash', amount: 52_300, tendered: 100_000 }),
    ).toEqual({
      total: 52_300,
      paid: 0,
      due: 52_300,
      rounding: 700,
      tip: 0,
      toCollect: 53_000,
      change: 47_000,
    });
    expect(
      paymentFigures(draft, snapshot, { method: 'card', amount: 52_300, tendered: null }).rounding,
    ).toBe(0);
    expect(quickCashAmounts(53_000)).toEqual([53_000, 100_000, 200_000, 500_000]);
  });
});

describe('tip (PAY-05, D-54)', () => {
  it('adds the tip to what the customer pays, not to the order', async () => {
    const draft = teaAndFish();
    const figures = paymentFigures(draft, snapshot, {
      method: 'cash',
      amount: 52_300,
      tendered: 100_000,
      tip: 20_000,
    });
    expect(figures).toMatchObject({ total: 52_300, rounding: 700, tip: 20_000, toCollect: 73_000 });
    expect(figures.change).toBe(27_000);
    const result = await takePayment(
      draft,
      { method: 'cash', amount: 52_300, tendered: 100_000, tip: 20_000, reference: null },
      context(),
    );
    const paid = result.ok ? result.paidOrder : null;
    expect(paid?.total).toBe(52_300);
    expect(paid?.payments[0]).toMatchObject({ tipAmount: 20_000, change: 27_000 });
    const sent = (await engine.listOpen()).reverse();
    expect(sent[1]?.payload).toMatchObject({ tipAmount: 20_000, roundingAmount: 700 });
  });
});

describe('takePayment', () => {
  it('needs an open shift', async () => {
    const result = await takePayment(
      teaAndFish(),
      { method: 'cash', amount: 52_300, tendered: null, reference: null },
      { ...context(), shift: null },
    );
    expect(result).toEqual({ ok: false, problem: 'no_shift' });
  });

  it('sends the order and the payment, keeps the paid order and gives an offline call number', async () => {
    const result = await takePayment(
      teaAndFish(),
      { method: 'cash', amount: 52_300, tendered: 100_000, reference: null },
      context(),
    );
    expect(result.ok).toBe(true);
    const paid = result.ok ? result.paidOrder : null;
    expect(paid).toMatchObject({ queueNumber: 1, queuePrefix: 'P01', total: 52_300 });
    expect(paid?.payments[0]).toMatchObject({ roundingAmount: 700, change: 47_000 });
    expect(await getLocalOrder(paid?.id ?? '', database)).not.toBeNull();
    const sent = (await engine.listOpen()).reverse();
    expect(sent.map((entry) => entry.type)).toEqual(['order.create', 'payment.create']);
    expect(sent[1]?.payload).toMatchObject({
      amount: 52_300,
      roundingAmount: 700,
      tendered: 100_000,
      cashSessionId: shift.id,
      queueNumber: 1,
    });
  });

  it('splits a paid order into kitchen tickets and sends them with the payment (D-63)', async () => {
    const station = {
      id: '00000000-0000-7000-8000-000000000700',
      branchId: IDS.branch,
      name: { vi: 'Bar' },
      receiveMode: 'printer' as const,
      warnMinutes: 8,
      overdueMinutes: 12,
      sortOrder: 0,
      isActive: true,
      updatedAt: '2026-12-02T00:00:00.000Z',
    };
    const result = await takePayment(
      teaAndFish(),
      { method: 'cash', amount: 52_300, tendered: null, reference: null },
      {
        ...context(),
        snapshot: {
          ...snapshot,
          kitchen: {
            stations: [station],
            routes: [{ stationId: station.id, categoryId: null, productId: IDS.tea }],
          },
        },
      },
    );
    const paid = result.ok ? result.paidOrder : null;
    const tea = paid?.cart.lines.find((line) => line.productId === IDS.tea);
    expect(paid?.kitchenTickets).toEqual([
      { id: expect.any(String) as string, stationId: station.id, itemIds: [tea?.id] },
    ]);
    const sent = (await engine.listOpen()).reverse();
    expect(sent[1]?.payload).toMatchObject({ kitchenTickets: paid?.kitchenTickets });
  });

  it('takes a part by card, then the rest in cash (POS-31)', async () => {
    const first = await takePayment(
      teaAndFish(),
      { method: 'card', amount: 20_000, tendered: null, reference: 'POS 1' },
      context(),
    );
    expect(first.ok && first.paidOrder).toBe(null);
    const draft = first.ok ? first.draft : createDraft();
    expect(
      paymentFigures(draft, snapshot, { method: 'cash', amount: 32_300, tendered: null }),
    ).toMatchObject({
      due: 32_300,
      rounding: 700,
    });
    const tooLow = await takePayment(
      draft,
      { method: 'cash', amount: 32_300, tendered: 32_500, reference: null },
      context(),
    );
    expect(tooLow).toEqual({ ok: false, problem: 'tendered_too_low' });
    const second = await takePayment(
      draft,
      { method: 'cash', amount: 32_300, tendered: 33_000, reference: null },
      context(),
    );
    expect(second.ok && second.paidOrder?.payments).toHaveLength(2);
  });
});
