import { createHmac } from 'node:crypto';

import { hashRaw } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  apiErrorSchema,
  refundSchema,
  apiSuccessSchema,
  orderSchema,
  syncPushResultSchema,
  syncSnapshotSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createAccount, createBranch, openSession } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { cashSessions } from '../cash/schema.js';
import { OrdersService } from '../orders/orders.service.js';
import { orderEvents } from '../orders/schema.js';
import { users } from '../users/schema.js';
import { syncCommands } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { SyncCommand, SyncPushResult } from '@fnb/contract';

/** M3-14: snapshot for offline POS and the idempotent outbox push (SYNC-01, 02, 07). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string; secret: string };
let menu: TestMenu;
let cashier: TestSession;
let managerId: string;
let seq = 0;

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
  managerId = await createAccount(test, {
    username: 'manager',
    pin: '135790',
    role: { code: 'manager', branchId },
  });
  seq = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const resultBody = apiSuccessSchema(syncPushResultSchema);

function command(
  type: string,
  aggregateId: string | null,
  payload: Record<string, unknown>,
  overrides: Partial<SyncCommand> = {},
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
    payload: { actorUserId: cashier.userId, ...payload },
    ...overrides,
  };
}

async function push(commands: SyncCommand[], session = cashier): Promise<SyncPushResult> {
  const response = await test.http
    .post('/sync/push')
    .set(session.headers(branchId))
    .send({ commands });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return resultBody.parse(response.body).data;
}

function createOrder(orderId: string, number: number, extra: Record<string, unknown> = {}) {
  return command('order.create', orderId, {
    id: orderId,
    invoiceNumber: invoiceNumber(device.code, number),
    orderType: 'takeaway',
    lines: [hotdogLine(menu)],
    clientTotal: 45_000,
    ...extra,
  });
}

function pay(orderId: string, sessionId: string, actor = cashier.userId) {
  return command('payment.create', orderId, {
    id: uuidv7(),
    method: 'cash',
    amount: 45_000,
    cashSessionId: sessionId,
    actorUserId: actor,
  });
}

async function order(id: string) {
  const response = await test.http.get(`/orders/${id}`).set(cashier.headers(branchId)).expect(200);
  return apiSuccessSchema(orderSchema).parse(response.body).data;
}

describe('GET /sync/snapshot', () => {
  it('gives the menu, staff and offline PIN data only a device secret can use', async () => {
    const response = await test.http
      .get('/sync/snapshot')
      .set(cashier.headers(branchId))
      .expect(200);
    const snapshot = apiSuccessSchema(syncSnapshotSchema).parse(response.body).data;
    expect(snapshot).toMatchObject({
      calcVersion: CALC_VERSION,
      device: { id: device.id, code: 'Q1-P01' },
      counters: { lastSeq: 0, lastInvoiceNumber: 0 },
      cashSessionId: null,
    });
    expect(Date.parse(snapshot.expiresAt) - Date.parse(snapshot.generatedAt)).toBe(72 * 3_600_000);
    expect(snapshot.menu.products).toHaveLength(2);
    const manager = snapshot.staff.find((person) => person.userId === managerId);
    expect(manager?.permissions).toContain('order.refund');
    const pin = manager?.pin;
    expect(pin?.algorithm).toBe('argon2id');
    // What the POS does offline: hash the typed PIN again, key it with the device secret.
    const raw = await hashRaw('135790', {
      salt: Buffer.from(pin?.salt ?? '', 'base64'),
      memoryCost: pin?.memoryCost,
      timeCost: pin?.timeCost,
      parallelism: pin?.parallelism,
    });
    const keyed = (secret: string) => createHmac('sha256', secret).update(raw).digest('base64url');
    expect(keyed(device.secret)).toBe(pin?.keyedHash);
    expect(keyed('another-device')).not.toBe(pin?.keyedHash);
  });

  it('needs a session on a device', async () => {
    const manager = await openSession(test, managerId);
    const response = await test.http.get('/sync/snapshot').set(manager.headers(branchId));
    expect(apiErrorSchema.parse(response.body).error.code).toBe('DEVICE_SESSION_REQUIRED');
  });
});

describe('POST /sync/push', () => {
  it('applies a day offline once, even when pushed twice', async () => {
    const sessionId = uuidv7();
    const orderId = uuidv7();
    const commands = [
      command('cash_session.open', sessionId, { id: sessionId, openingFloat: 200_000 }),
      createOrder(orderId, 1),
      pay(orderId, sessionId),
    ];
    const first = await push(commands);
    expect(first.results.map((result) => result.outcome)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ]);
    expect(first.contiguousSeq).toBe(3);
    // M3-41: the session got its code from the branch counter, the device's provisional one
    // (prefix, device code, outbox number) is kept with it.
    expect(first.results[0]?.documentCode).toBe('CA-Q1-0001');
    const [stored] = await test.db
      .select({ code: cashSessions.code, provisionalCode: cashSessions.provisionalCode })
      .from(cashSessions)
      .where(eq(cashSessions.id, sessionId));
    expect(stored).toEqual({ code: 'CA-Q1-0001', provisionalCode: 'CA-Q1-P01-0001' });
    const again = await push(commands);
    expect(again.results).toEqual(first.results);
    expect(await order(orderId)).toMatchObject({
      paymentStatus: 'paid',
      status: 'sent',
      isOffline: true,
      cashSessionId: sessionId,
    });
    expect(await test.db.select().from(syncCommands)).toHaveLength(3);
  });

  it('answers the codes of pay-ins, pay-outs and refunds made offline (M3-41)', async () => {
    const sessionId = uuidv7();
    const orderId = uuidv7();
    const refundId = uuidv7();
    const commands = [
      command('cash_session.open', sessionId, { id: sessionId, openingFloat: 200_000 }),
      command('cash_session.movement', sessionId, {
        id: uuidv7(),
        kind: 'pay_in',
        amount: 50_000,
        reason: 'Tiền lẻ',
      }),
      createOrder(orderId, 1),
      pay(orderId, sessionId),
      command('order.refund', orderId, {
        id: refundId,
        items: null,
        reason: 'Khách đổi ý',
        cashSessionId: sessionId,
        actorUserId: managerId,
      }),
    ];
    const result = await push(commands);
    expect(result.results.map((row) => [row.outcome, row.documentCode ?? null])).toEqual([
      ['accepted', 'CA-Q1-0001'],
      ['accepted', 'NT-Q1-0001'],
      ['accepted', null],
      ['accepted', null],
      ['accepted', 'HT-Q1-0001'],
    ]);
    const list = await test.http
      .get(`/orders/${orderId}/refunds`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(apiSuccessSchema(refundSchema.array()).parse(list.body).data[0]).toMatchObject({
      code: 'HT-Q1-0001',
      provisionalCode: 'HT-Q1-P01-0005',
    });
  });

  it('holds commands after a missing seq with retry, then applies them in order', async () => {
    const sessionId = uuidv7();
    const orderId = uuidv7();
    const open = command('cash_session.open', sessionId, { id: sessionId, openingFloat: 0 });
    const create = createOrder(orderId, 1);
    const payment = pay(orderId, sessionId);
    const early = await push([create, payment]);
    expect(early.results.map((result) => [result.outcome, result.errorCode])).toEqual([
      ['retry', 'SYNC_SEQ_GAP'],
      ['retry', 'SYNC_SEQ_GAP'],
    ]);
    expect(early.contiguousSeq).toBe(0);
    const all = await push([payment, open, create]);
    expect(all.results.map((result) => result.outcome)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ]);
    expect(all.contiguousSeq).toBe(3);
  });

  it('retries every later command of an aggregate after a system error', async () => {
    const first = uuidv7();
    const second = uuidv7();
    const service = test.app.get(OrdersService);
    vi.spyOn(service, 'update').mockImplementationOnce(() => Promise.reject(new Error('db down')));
    const commands = [
      createOrder(first, 1),
      command('order.update', first, {
        orderType: 'dine_in',
        lines: [hotdogLine(menu, 2)],
        clientTotal: 90_000,
      }),
      command('order.discard', first, {}),
      createOrder(second, 2),
    ];
    const result = await push(commands);
    expect(result.results.map((row) => [row.outcome, row.errorCode])).toEqual([
      ['accepted', null],
      ['retry', 'INTERNAL_ERROR'],
      ['retry', 'SYNC_SEQ_GAP'],
      ['retry', 'SYNC_SEQ_GAP'],
    ]);
    expect(result.contiguousSeq).toBe(1);
    const later = await push(commands.slice(1));
    expect(later.results.map((row) => row.outcome)).toEqual(['accepted', 'accepted', 'accepted']);
    expect((await order(first)).status).toBe('voided');
  });

  it('keeps offline sales that break prices or permissions, flagged', async () => {
    const staff = await signInOnDevice(test, 'staff', branchId, device.id);
    const sessionId = uuidv7();
    const cheap = uuidv7();
    const result = await push([
      command('cash_session.open', sessionId, { id: sessionId, openingFloat: 0 }),
      command('order.create', cheap, {
        id: cheap,
        invoiceNumber: invoiceNumber(device.code, 1),
        orderType: 'takeaway',
        lines: [{ ...hotdogLine(menu), unitPrice: 40_000 }],
        clientTotal: 40_000,
      }),
      command('order.discount_order', cheap, {
        discount: { kind: 'percent', percent: 50 },
        reason: 'Bạn bè',
      }),
      command('payment.create', cheap, {
        id: uuidv7(),
        method: 'cash',
        amount: 20_000,
        cashSessionId: sessionId,
        actorUserId: staff.userId,
      }),
    ]);
    expect(result.results.map((row) => [row.outcome, row.errorCode])).toEqual([
      ['accepted', null],
      ['flagged', 'PRICE_MISMATCH'],
      ['flagged', 'OFFLINE_PERMISSION_VIOLATION'],
      ['flagged', 'OFFLINE_PERMISSION_VIOLATION'],
    ]);
    expect(await order(cheap)).toMatchObject({
      total: 20_000,
      paymentStatus: 'paid',
      flags: ['PRICE_MISMATCH', 'OFFLINE_PERMISSION_VIOLATION'],
    });
  });

  it('keeps an edit of an order already paid as an adjustment', async () => {
    const sessionId = uuidv7();
    const orderId = uuidv7();
    await push([
      command('cash_session.open', sessionId, { id: sessionId, openingFloat: 0 }),
      createOrder(orderId, 1),
      pay(orderId, sessionId),
    ]);
    const late = await push([
      command('order.update', orderId, {
        orderType: 'takeaway',
        lines: [hotdogLine(menu, 3)],
        clientTotal: 135_000,
      }),
    ]);
    expect(late.results[0]).toMatchObject({ outcome: 'flagged', errorCode: 'ORDER_NOT_EDITABLE' });
    const events = await test.db
      .select({ type: orderEvents.type })
      .from(orderEvents)
      .where(eq(orderEvents.orderId, orderId));
    expect(events.map((event) => event.type)).toContain('offline_adjustment');
    expect((await order(orderId)).total).toBe(45_000);
  });

  it('refuses for good what it cannot read, without blocking what follows', async () => {
    const orderId = uuidv7();
    const result = await push([
      command('order.teleport', orderId, {}),
      command('order.create', orderId, { id: 'not-a-uuid' }),
      createOrder(orderId, 1),
    ]);
    expect(result.results.map((row) => [row.outcome, row.errorCode])).toEqual([
      ['rejected', 'SYNC_UNKNOWN_COMMAND'],
      ['rejected', 'VALIDATION_FAILED'],
      ['accepted', null],
    ]);
    expect(result.contiguousSeq).toBe(3);
  });

  it('lets a session closed offline wait until its last command arrived', async () => {
    const sessionId = uuidv7();
    const orderId = uuidv7();
    const open = command('cash_session.open', sessionId, { id: sessionId, openingFloat: 0 });
    const create = createOrder(orderId, 1);
    const payment = pay(orderId, sessionId);
    const close = command('cash_session.close', sessionId, {
      countedAmount: 45_000,
      lastSeq: 3,
    });
    await push([open, close]);
    const [waiting] = await test.db
      .select()
      .from(cashSessions)
      .where(eq(cashSessions.id, sessionId));
    expect(waiting?.status).toBe('open');
    await push([create, payment, close]);
    const [closed] = await test.db
      .select()
      .from(cashSessions)
      .where(eq(cashSessions.id, sessionId));
    expect(closed).toMatchObject({ status: 'pending_approval', difference: 0 });
  });

  it('adds wrong PINs typed offline to the lockout counter', async () => {
    await push([command('staff.pin_failed', null, { userId: managerId, count: 5 })]);
    const [row] = await test.db.select().from(users).where(eq(users.id, managerId));
    expect(row?.failedAttempts).toBe(5);
    expect(row?.lockedAt).not.toBeNull();
  });
});
