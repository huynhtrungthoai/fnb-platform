import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  apiSuccessSchema,
  deviceEventResultSchema,
  syncPushResultSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { auditLogs } from '../audit/schema.js';
import { orderEvents } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { SyncCommand } from '@fnb/contract';

/** M3-36 (D-53): prints, reprints and drawer openings made on the POS are recorded once. */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let staff: TestSession;
let seq = 0;

const resultBody = apiSuccessSchema(deviceEventResultSchema);
const pushBody = apiSuccessSchema(syncPushResultSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  device = await createDevice(test, branchId, 'Q1-P01');
  menu = await seedTestMenu(test);
  cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
  staff = await signInOnDevice(test, 'staff', branchId, device.id);
  seq = 0;
});

async function createOrder(number = 1): Promise<string> {
  const id = uuidv7();
  const response = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id,
      invoiceNumber: invoiceNumber(device.code, number),
      orderType: 'takeaway',
      lines: [hotdogLine(menu)],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 45_000,
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return id;
}

function eventsOf(orderId: string, type: 'printed' | 'reprinted') {
  return test.db
    .select()
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, type)));
}

function auditOf(action: string) {
  return test.db.select().from(auditLogs).where(eq(auditLogs.action, action));
}

describe('POST /orders/:id/prints and /reprints', () => {
  it('records a print once, however often the device sends it', async () => {
    const orderId = await createOrder();
    const body = { id: uuidv7(), kind: 'provisional' };
    const first = await test.http
      .post(`/orders/${orderId}/prints`)
      .set(cashier.headers(branchId))
      .send(body);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(resultBody.parse(first.body).data.isDuplicate).toBe(false);
    const again = await test.http
      .post(`/orders/${orderId}/prints`)
      .set(cashier.headers(branchId))
      .send(body);
    expect(resultBody.parse(again.body).data.isDuplicate).toBe(true);
    const rows = await eventsOf(orderId, 'printed');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).toEqual({ kind: 'provisional', openedDrawer: false });
  });

  it('records a reprint in the history and the audit log; staff without the right is refused', async () => {
    const orderId = await createOrder();
    const ok = await test.http
      .post(`/orders/${orderId}/reprints`)
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), reprintCount: 1 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await eventsOf(orderId, 'reprinted')).toHaveLength(1);
    const audit = await auditOf('order.reprint');
    expect(audit).toHaveLength(1);
    expect(audit[0]?.entityId).toBe(orderId);

    const refused = await test.http
      .post(`/orders/${orderId}/reprints`)
      .set(staff.headers(branchId))
      .send({ id: uuidv7(), reprintCount: 2 });
    expect(refused.status).toBe(403);
    expect(apiErrorSchema.parse(refused.body).error.code).toBe('PERMISSION_DENIED');
  });
});

describe('POST /cash-drawer/openings', () => {
  it('needs a reason and order.open_drawer, and writes the audit log once', async () => {
    const body = { id: uuidv7(), reason: 'Đổi tiền lẻ cho khách' };
    const first = await test.http
      .post('/cash-drawer/openings')
      .set(cashier.headers(branchId))
      .send(body);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const again = await test.http
      .post('/cash-drawer/openings')
      .set(cashier.headers(branchId))
      .send(body);
    expect(resultBody.parse(again.body).data.isDuplicate).toBe(true);
    const rows = await auditOf('cash_drawer.open');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.after).toEqual({ reason: 'Đổi tiền lẻ cho khách', cashSessionId: null });

    const empty = await test.http
      .post('/cash-drawer/openings')
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), reason: ' ' });
    expect(empty.status).toBe(400);
    const refused = await test.http
      .post('/cash-drawer/openings')
      .set(staff.headers(branchId))
      .send({ id: uuidv7(), reason: 'Thử' });
    expect(refused.status).toBe(403);
  });
});

describe('outbox commands', () => {
  function command(
    type: string,
    aggregateId: string | null,
    payload: Record<string, unknown>,
    actor = cashier,
  ): SyncCommand {
    seq += 1;
    return {
      id: uuidv7(),
      seq,
      type,
      aggregateId,
      occurredAt: new Date().toISOString(),
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      payload: { actorUserId: actor.userId, ...payload },
    };
  }

  async function push(commands: SyncCommand[]) {
    const response = await test.http
      .post('/sync/push')
      .set(cashier.headers(branchId))
      .send({ commands });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return pushBody.parse(response.body).data.results;
  }

  it('applies print, reprint and drawer commands once and flags a reprint without the right', async () => {
    const orderId = await createOrder();
    const commands = [
      command('order.print', orderId, { id: uuidv7(), kind: 'bill', openedDrawer: true }),
      command('order.reprint', orderId, { id: uuidv7(), reprintCount: 1 }),
      command('cash_drawer.open', null, { id: uuidv7(), reason: 'Kiểm két' }),
      command('order.reprint', orderId, { id: uuidv7(), reprintCount: 2 }, staff),
    ];
    const results = await push(commands);
    expect(results.map((result) => result.outcome)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      'flagged',
    ]);
    expect(results[3]?.errorCode).toBe('OFFLINE_PERMISSION_VIOLATION');
    // The device sends the same commands again: nothing is recorded twice.
    const again = await push(commands);
    expect(again.map((result) => result.outcome)).toEqual(results.map((r) => r.outcome));
    expect(await eventsOf(orderId, 'printed')).toHaveLength(1);
    expect(await eventsOf(orderId, 'reprinted')).toHaveLength(2);
    expect(await auditOf('order.reprint')).toHaveLength(2);
    expect(await auditOf('cash_drawer.open')).toHaveLength(1);
  });
});
