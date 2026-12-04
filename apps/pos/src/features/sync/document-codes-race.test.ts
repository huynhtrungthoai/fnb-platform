import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPosDatabase } from '../../lib/db';
import { createFakeApi, tokens } from '../../test/fake-api';
import { makeStaff } from '../../test/fixtures';
import { giveRefund } from '../orders/refund';
import { getLocalOrder, localOrderSchema, saveLocalOrder } from '../payment/order-history';
import { openShiftOnDevice, recordMovement } from '../shift/shift-actions';
import { loadShift } from '../shift/shift-store';
import { createSyncEngine } from './sync-engine';

import type { PosDatabase } from '../../lib/db';
import type { StaffSession } from '../session/session-store';
import type { SyncEngine } from './sync-engine';
import type { SyncCommand } from '@fnb/contract';

/**
 * M3-41 fix: a push already running when the POS stores a document can answer the document's
 * code before the document is stored. The code must still land on it.
 */

let database: PosDatabase;
let engine: SyncEngine;
let counter = 0;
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

const CODES: Record<string, string> = {
  'cash_session.open': 'CA-Q1-0007',
  'cash_session.movement': 'RT-Q1-0004',
  'order.refund': 'HT-Q1-0002',
};

function commandsOf(body: unknown): SyncCommand[] {
  const commands = (body as { commands?: SyncCommand[] } | null)?.commands;
  return commands ?? [];
}

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`document-codes-race-${counter}`);
  const fake = createFakeApi((request) => ({
    status: 200,
    body: {
      data: {
        results: commandsOf(request.body).map((command) => ({
          id: command.id,
          outcome: 'accepted',
          errorCode: null,
          documentCode: CODES[command.type] ?? null,
        })),
        contiguousSeq: commandsOf(request.body).at(-1)?.seq ?? 0,
      },
    },
  }));
  fake.api.http.tokenStore.set(tokens());
  const real = createSyncEngine({ api: fake.api, database });
  // The push of another action runs right after the command is stored, before the caller has
  // stored the document: the order that lost the code before the fix.
  engine = {
    ...real,
    async enqueue(type, aggregateId, payload, versions) {
      const entry = await real.enqueue(type, aggregateId, payload, versions);
      await real.push();
      return entry;
    },
  };
});

afterEach(async () => {
  await engine.push();
  engine.stop();
  await database.delete();
});

const context = () => ({ session, engine, database, deviceCode: 'Q1-P01' });

describe('document codes answered before the document is stored (M3-41)', () => {
  it('gives the session and a pay-out their real codes', async () => {
    const shift = await openShiftOnDevice(200_000, context());
    expect(shift.code).toBe('CA-Q1-0007');
    const moved = await recordMovement(
      shift,
      { kind: 'pay_out', amount: 30_000, reason: 'Mua đá', approverUserId: null },
      context(),
    );
    expect(moved.movements[0]?.code).toBe('RT-Q1-0004');
    const stored = await loadShift(database);
    expect(stored?.code).toBe('CA-Q1-0007');
    expect(stored?.movements.map((movement) => movement.code)).toEqual(['RT-Q1-0004']);
  });

  it('gives a refund its real code', async () => {
    const order = localOrderSchema.parse({
      id: '00000000-0000-7000-8000-0000000000c1',
      orderType: 'takeaway',
      cart: { lines: [], note: null },
      invoiceNumber: 'Q1-P01-000001',
      customerName: null,
      customerPhone: null,
      deliveryAddress: null,
      guestCount: null,
      surcharges: [],
      lineDiscounts: {},
      orderDiscount: null,
      synced: null,
      payments: [],
      total: 29_000,
      queueNumber: null,
      queuePrefix: null,
      cashierName: 'Nguyễn Lan',
      cashSessionId: null,
      businessDate: '2026-12-02',
      paidAt: '2026-12-02T04:00:00.000Z',
      createdAt: '2026-12-02T04:00:00.000Z',
      updatedAt: '2026-12-02T04:00:00.000Z',
    });
    await saveLocalOrder(order, database);
    const next = await giveRefund(
      order,
      {
        plan: { isFull: true, lines: [], amount: 29_000, left: 29_000 },
        reason: 'Khách đổi ý',
        reasonId: null,
        approverUserId: null,
        approverName: null,
      },
      { ...context(), cashSessionId: '00000000-0000-7000-8000-0000000000c2' },
    );
    expect(next.refunds[0]?.code).toBe('HT-Q1-0002');
    expect((await getLocalOrder(order.id, database))?.refunds[0]?.code).toBe('HT-Q1-0002');
  });
});
