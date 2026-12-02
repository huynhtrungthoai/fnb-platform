import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  apiSuccessSchema,
  orderSchema,
  syncPushResultSchema,
  syncSnapshotSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { orderEvents } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Order, SyncCommand } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-15: invoice numbers per device with counter recovery, daily call numbers (SYNC-06, POS-09). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let drawer: { sessionId: string };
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
  drawer = await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
  seq = 0;
});

const orderBody = apiSuccessSchema(orderSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

function create(number: string, id = uuidv7()) {
  return test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id,
      invoiceNumber: number,
      orderType: 'takeaway',
      lines: [hotdogLine(menu)],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 45_000,
    });
}

async function paid(number: number): Promise<Order> {
  const id = uuidv7();
  await create(invoiceNumber(device.code, number), id).expect(201);
  const response = await test.http
    .post(`/orders/${id}/payments`)
    .set(cashier.headers(branchId))
    .send({ id: uuidv7(), method: 'cash', amount: 45_000 })
    .expect(201);
  return orderBody.parse(response.body).data;
}

function command(type: string, aggregateId: string, payload: Record<string, unknown>): SyncCommand {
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
  };
}

async function push(commands: SyncCommand[]) {
  const response = await test.http
    .post('/sync/push')
    .set(cashier.headers(branchId))
    .send({ commands })
    .expect(200);
  return apiSuccessSchema(syncPushResultSchema).parse(response.body).data;
}

async function lastInvoiceNumber(): Promise<number> {
  const response = await test.http.get('/sync/snapshot').set(cashier.headers(branchId)).expect(200);
  return apiSuccessSchema(syncSnapshotSchema).parse(response.body).data.counters.lastInvoiceNumber;
}

describe('invoice numbers (SYNC-06)', () => {
  it('takes only numbers of the device and keeps the highest one for recovery', async () => {
    const other = await create('Q1-P02-000001');
    expect(other.status).toBe(400);
    expect(errorOf(other)).toMatchObject({
      code: 'INVOICE_NUMBER_INVALID',
      params: { deviceCode: 'Q1-P01' },
    });
    expect(errorOf(await create('HD-1')).code).toBe('INVOICE_NUMBER_INVALID');

    await create(invoiceNumber(device.code, 5)).expect(201);
    await create(invoiceNumber(device.code, 3)).expect(201);
    expect(await lastInvoiceNumber()).toBe(5);
    const taken = await create(invoiceNumber(device.code, 5));
    expect(errorOf(taken)).toMatchObject({
      code: 'INVOICE_NUMBER_TAKEN',
      params: { lastNumber: 5 },
    });
  });

  it('gives an offline order with a used number the next free one, and flags it', async () => {
    await create(invoiceNumber(device.code, 7)).expect(201);
    const orderId = uuidv7();
    const result = await push([
      command('order.create', orderId, {
        id: orderId,
        invoiceNumber: invoiceNumber(device.code, 7),
        orderType: 'takeaway',
        lines: [hotdogLine(menu)],
        clientTotal: 45_000,
      }),
    ]);
    expect(result.results[0]).toMatchObject({
      outcome: 'flagged',
      errorCode: 'INVOICE_NUMBER_TAKEN',
    });
    const response = await test.http.get(`/orders/${orderId}`).set(cashier.headers(branchId));
    expect(orderBody.parse(response.body).data).toMatchObject({
      invoiceNumber: 'Q1-P01-000008',
      flags: ['INVOICE_NUMBER_TAKEN'],
    });
    const [event] = await test.db
      .select({ data: orderEvents.data })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, 'created')));
    expect(event?.data).toEqual({ deviceInvoiceNumber: 'Q1-P01-000007' });
    expect(await lastInvoiceNumber()).toBe(8);
  });
});

describe('call numbers (POS-09)', () => {
  it('counts from 1 per business day when paid; offline numbers keep the device prefix', async () => {
    const first = await paid(1);
    const second = await paid(2);
    expect([first.queueNumber, second.queueNumber]).toEqual([1, 2]);
    expect(first.queuePrefix).toBeNull();

    const orderId = uuidv7();
    await push([
      command('order.create', orderId, {
        id: orderId,
        invoiceNumber: invoiceNumber(device.code, 3),
        orderType: 'takeaway',
        lines: [hotdogLine(menu)],
        clientTotal: 45_000,
      }),
      command('payment.create', orderId, {
        id: uuidv7(),
        method: 'cash',
        amount: 45_000,
        cashSessionId: drawer.sessionId,
        queueNumber: 2,
      }),
    ]);
    const response = await test.http.get(`/orders/${orderId}`).set(cashier.headers(branchId));
    expect(orderBody.parse(response.body).data).toMatchObject({
      queueNumber: 2,
      queuePrefix: 'P01',
    });

    const yesterday = uuidv7();
    const old = new Date(Date.now() - 86_400_000).toISOString();
    await push([
      {
        ...command('order.create', yesterday, {
          id: yesterday,
          invoiceNumber: invoiceNumber(device.code, 4),
          orderType: 'takeaway',
          lines: [hotdogLine(menu)],
          clientTotal: 45_000,
        }),
        occurredAt: old,
      },
      {
        ...command('payment.create', yesterday, {
          id: uuidv7(),
          method: 'cash',
          amount: 45_000,
          cashSessionId: drawer.sessionId,
        }),
        occurredAt: old,
      },
    ]);
    const previous = await test.http.get(`/orders/${yesterday}`).set(cashier.headers(branchId));
    expect(orderBody.parse(previous.body).data).toMatchObject({
      queueNumber: 1,
      queuePrefix: null,
    });
  });
});
