import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPosDatabase } from '../../lib/db';
import { createFakeApi } from '../../test/fake-api';
import { IDS } from '../../test/fixtures';
import { createSyncEngine } from '../sync/sync-engine';
import { recordDrawerOpening, recordOrderPrint, recordReprint } from './print-records';

import type { PosDatabase } from '../../lib/db';
import type { SyncEngine } from '../sync/sync-engine';

let database: PosDatabase;
let engine: SyncEngine;
let counter = 0;
const ORDER_ID = '0190a000-0000-7000-8000-0000000000aa';

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`print-records-${counter}`);
  // Offline: commands stay in the outbox where the test reads them.
  engine = createSyncEngine({ api: createFakeApi(() => null).api, database });
});

afterEach(async () => {
  await engine.push();
  engine.stop();
  await database.delete();
});

describe('print records (D-53)', () => {
  it('queues a print, a reprint with its approver and a drawer opening for the server', async () => {
    await recordOrderPrint(ORDER_ID, 'bill', true, { actorUserId: IDS.cashier }, engine);
    await recordReprint(
      ORDER_ID,
      2,
      {
        actorUserId: IDS.cashier,
        approval: { approverUserId: IDS.manager, reason: 'In lại bill' },
      },
      engine,
    );
    await recordDrawerOpening('Đổi tiền lẻ', null, { actorUserId: IDS.cashier }, engine);
    const entries = (await engine.listOpen()).reverse();
    expect(entries.map((entry) => [entry.type, entry.aggregateId])).toEqual([
      ['order.print', ORDER_ID],
      ['order.reprint', ORDER_ID],
      ['cash_drawer.open', null],
    ]);
    expect(entries[0]?.payload).toMatchObject({ kind: 'bill', openedDrawer: true, approval: null });
    expect(entries[1]?.payload).toMatchObject({
      reprintCount: 2,
      approval: { approverUserId: IDS.manager },
    });
    expect(entries[2]?.payload).toMatchObject({ reason: 'Đổi tiền lẻ', cashSessionId: null });
    // Each record has its own id, so the server keeps it once however often it is sent.
    const ids = entries.map((entry) => entry.payload.id);
    expect(new Set(ids).size).toBe(3);
  });
});
