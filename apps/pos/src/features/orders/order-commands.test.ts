import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createMenuIndex } from '@fnb/pos-core';

import { createPosDatabase } from '../../lib/db';
import { createFakeApi } from '../../test/fake-api';
import { IDS, makeSnapshot, MENU } from '../../test/fixtures';
import { createDraft, draftStore, addSelection, changeLineQuantity } from '../sale/draft-store';
import { createSyncEngine } from '../sync/sync-engine';
import { discardDraft, sendDraft } from './order-commands';

import type { PosDatabase } from '../../lib/db';
import type { SyncEngine } from '../sync/sync-engine';

let database: PosDatabase;
let engine: SyncEngine;
let counter = 0;
const menu = createMenuIndex(MENU);
const snapshot = makeSnapshot();

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`order-commands-${counter}`);
  // Offline: commands stay in the outbox where the test reads them.
  engine = createSyncEngine({ api: createFakeApi(() => null).api, database });
  draftStore.set(createDraft('takeaway'));
});

afterEach(async () => {
  await engine.push();
  engine.stop();
  await database.delete();
});

const context = () => ({
  snapshot,
  deviceCode: 'Q1-P01',
  actorUserId: IDS.cashier,
  engine,
});

async function commands() {
  return (await engine.listOpen()).reverse().map((entry) => ({
    type: entry.type,
    payload: entry.payload,
  }));
}

describe('sendDraft', () => {
  it('creates the order once with an invoice number, then sends only what changed', async () => {
    addSelection(menu, {
      productId: IDS.tea,
      variantId: null,
      modifiers: [],
      quantity: 2,
      note: null,
    });
    const first = await sendDraft(draftStore.get(), context());
    expect(first.invoiceNumber).toMatch(/^Q1-P01-\d{6}$/);
    const again = await sendDraft(first, context());
    expect(await commands()).toHaveLength(1);

    draftStore.set(again);
    const lineId = again.cart.lines[0]?.id ?? '';
    changeLineQuantity(lineId, 3);
    const discounted = {
      ...draftStore.get(),
      cart: {
        ...draftStore.get().cart,
        lines: draftStore.get().cart.lines.map((line) => ({
          ...line,
          discount: { kind: 'percent' as const, percent: 10 },
        })),
      },
      lineDiscounts: {
        [lineId]: {
          discount: { kind: 'percent' as const, percent: 10 },
          reason: 'Khách quen',
          reasonId: null,
          approverUserId: IDS.manager,
        },
      },
    };
    await sendDraft(discounted, context());
    const sent = await commands();
    expect(sent.map((command) => command.type)).toEqual([
      'order.create',
      'order.update',
      'order.discount_item',
    ]);
    expect(sent[0]?.payload).toMatchObject({ clientTotal: 58_000, actorUserId: IDS.cashier });
    expect(sent[1]?.payload).toMatchObject({ clientTotal: 87_000 });
    expect(sent[2]?.payload).toMatchObject({
      itemId: lineId,
      reason: 'Khách quen',
      approval: { approverUserId: IDS.manager },
    });
  });

  it('discards only drafts the server holds', async () => {
    const draft = createDraft();
    await discardDraft(draft, context());
    expect(await commands()).toHaveLength(0);
    addSelection(menu, {
      productId: IDS.tea,
      variantId: null,
      modifiers: [],
      quantity: 1,
      note: null,
    });
    const sent = await sendDraft(draftStore.get(), context());
    await discardDraft(sent, context());
    expect((await commands()).map((command) => command.type)).toEqual([
      'order.create',
      'order.discard',
    ]);
  });
});
