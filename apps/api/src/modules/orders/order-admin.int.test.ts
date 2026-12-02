import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  orderDaySummarySchema,
  orderEventSchema,
  orderListItemSchema,
  orderSchema,
  pageMetaSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M3-27: what the Admin order screens read (list with names, day figures, history). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;

const listBody = apiSuccessSchema(orderListItemSchema.array()).extend({ meta: pageMetaSchema });
const orderBody = apiSuccessSchema(orderSchema);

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
});

async function createOrder(number: number, phone: string | null = null): Promise<string> {
  const id = uuidv7();
  const response = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id,
      invoiceNumber: invoiceNumber(device.code, number),
      orderType: 'takeaway',
      lines: [hotdogLine(menu)],
      customerPhone: phone,
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 45_000,
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return id;
}

describe('Admin order reads', () => {
  it('lists orders with the seller and device, finds a phone, sums the day and shows history', async () => {
    const paidId = await createOrder(1, '0912345678');
    await createOrder(2);
    await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
    const paid = await test.http
      .post(`/orders/${paidId}/payments`)
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), method: 'cash', amount: 45_000, tendered: 50_000, tipAmount: 5_000 });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    const order = orderBody.parse(paid.body).data;

    const list = await test.http.get('/orders').set(cashier.headers(branchId)).expect(200);
    const rows = listBody.parse(list.body).data;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ deviceCode: 'Q1-P01', createdByName: 'Test user' });

    const byPhone = await test.http
      .get('/orders?search=345678')
      .set(cashier.headers(branchId))
      .expect(200);
    expect(listBody.parse(byPhone.body).data.map((row) => row.id)).toEqual([paidId]);

    const day = await test.http
      .get(`/orders/day-summary?businessDate=${order.businessDate}`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(apiSuccessSchema(orderDaySummarySchema).parse(day.body).data).toMatchObject({
      paidOrders: 1,
      collected: 45_000,
      inKitchen: 1,
      voided: 0,
      refunded: 0,
    });

    const events = await test.http
      .get(`/orders/${paidId}/events`)
      .set(cashier.headers(branchId))
      .expect(200);
    const history = apiSuccessSchema(orderEventSchema.array()).parse(events.body).data;
    expect(history.map((event) => event.type)).toEqual(
      expect.arrayContaining(['created', 'payment']),
    );
    expect(history[0]?.actorName).toBe('Test user');
  });

  it('finds an order by the code of its refund (M3-41)', async () => {
    const id = await createOrder(1);
    await createOrder(2);
    await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
    await test.http
      .post(`/orders/${id}/payments`)
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), method: 'cash', amount: 45_000, tendered: 50_000 })
      .expect(201);
    const manager = await signInOnDevice(test, 'manager', branchId, device.id);
    await test.http
      .post(`/orders/${id}/refunds`)
      .set(manager.headers(branchId))
      .send({ id: uuidv7(), items: null, reason: 'Khách đổi ý' })
      .expect(201);
    const found = await test.http
      .get('/orders?search=ht-q1-0001')
      .set(cashier.headers(branchId))
      .expect(200);
    expect(listBody.parse(found.body).data.map((row) => row.id)).toEqual([id]);
  });

  it('keeps another branch out of the history', async () => {
    const id = await createOrder(1);
    const other = await createBranch(test, 'Q3');
    const manager = await signInAs(test, 'manager', other);
    await test.http.get(`/orders/${id}/events`).set(manager.headers(other)).expect(404);
  });
});
