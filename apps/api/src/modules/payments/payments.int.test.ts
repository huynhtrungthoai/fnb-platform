import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiErrorSchema, apiSuccessSchema, orderSchema, paymentSchema } from '@fnb/contract';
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
import { cashAccountBalances, cashAccounts, cashEntries } from '../cash/schema.js';
import { branchPaymentMethods } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { CreatePaymentInput, Order } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-10: cash and multi-method payments, tips (PAY-01 → 05). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let drawer: { sessionId: string; accountId: string };
let counter = 0;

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
  counter = 0;
});

const orderBody = apiSuccessSchema(orderSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

async function newOrder(): Promise<Order> {
  counter += 1;
  const response = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id: uuidv7(),
      invoiceNumber: invoiceNumber(device.code, counter),
      orderType: 'takeaway',
      lines: [hotdogLine(menu, 2)],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 90_000,
    })
    .expect(201);
  return orderBody.parse(response.body).data;
}

function pay(order: Order, body: Partial<CreatePaymentInput>, session = cashier) {
  return test.http
    .post(`/orders/${order.id}/payments`)
    .set(session.headers(branchId))
    .send({ id: uuidv7(), method: 'cash', amount: 90_000, ...body });
}

async function drawerLines() {
  return test.db
    .select({ kind: cashEntries.kind, amount: cashEntries.amount })
    .from(cashEntries)
    .where(eq(cashEntries.cashAccountId, drawer.accountId));
}

describe('POST /orders/:id/payments', () => {
  it('takes cash, gives change, books the drawer and sends the order to the kitchen', async () => {
    const order = await newOrder();
    const response = await pay(order, { tendered: 100_000, tipAmount: 5_000 });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const paid = orderBody.parse(response.body).data;
    expect(paid).toMatchObject({
      paymentStatus: 'paid',
      status: 'sent',
      paidAmount: 90_000,
      tipAmount: 5_000,
      cashSessionId: drawer.sessionId,
    });
    expect(paid.lines.every((line) => line.status === 'sent')).toBe(true);
    expect(paid.paidAt).not.toBeNull();

    const list = await test.http
      .get(`/orders/${order.id}/payments`)
      .set(cashier.headers(branchId))
      .expect(200);
    const [payment] = apiSuccessSchema(paymentSchema.array()).parse(list.body).data;
    expect(payment).toMatchObject({ changeAmount: 5_000, tendered: 100_000, method: 'cash' });
    expect(await drawerLines()).toEqual([
      { kind: 'sale', amount: 90_000 },
      { kind: 'tip', amount: 5_000 },
    ]);
    const [balance] = await test.db
      .select()
      .from(cashAccountBalances)
      .where(eq(cashAccountBalances.cashAccountId, drawer.accountId));
    expect(balance?.balance).toBe(95_000);
  });

  it('splits an order over several methods and keeps non-cash money out of the drawer', async () => {
    const [bank] = await test.db
      .insert(cashAccounts)
      .values({ branchId, kind: 'bank', name: 'Vietcombank' })
      .returning({ id: cashAccounts.id });
    const order = await newOrder();
    const first = await pay(order, { method: 'card', amount: 50_000, reference: 'POS 1234' });
    expect(orderBody.parse(first.body).data).toMatchObject({
      paymentStatus: 'partially_paid',
      status: 'draft',
    });
    const second = await pay(order, { amount: 40_000 });
    expect(orderBody.parse(second.body).data).toMatchObject({ paymentStatus: 'paid' });
    expect(await drawerLines()).toEqual([{ kind: 'sale', amount: 40_000 }]);
    const bankLines = await test.db
      .select({ amount: cashEntries.amount })
      .from(cashEntries)
      .where(eq(cashEntries.cashAccountId, bank?.id ?? ''));
    expect(bankLines).toEqual([{ amount: 50_000 }]);
  });

  it('rounds the cash that settles the order up to the branch step (POS-15, D-46)', async () => {
    const order = await newOrder();
    await pay(order, { method: 'card', amount: 300 }).expect(201);
    // 89.700đ still due: cash pays 90.000đ, 300đ of it is rounding (default step 1.000đ).
    const wrong = await pay(order, { amount: 89_700, tendered: 100_000 });
    expect(wrong.status).toBe(409);
    expect(errorOf(wrong)).toMatchObject({
      code: 'PAYMENT_ROUNDING_MISMATCH',
      params: { roundingAmount: 300 },
    });
    const card = await pay(order, { method: 'card', amount: 89_700, roundingAmount: 300 });
    expect(errorOf(card).code).toBe('PAYMENT_ROUNDING_MISMATCH');
    const right = await pay(order, { amount: 89_700, roundingAmount: 300, tendered: 100_000 });
    expect(right.status, JSON.stringify(right.body)).toBe(201);
    expect(orderBody.parse(right.body).data).toMatchObject({
      paymentStatus: 'paid',
      roundingAmount: 300,
      paidAmount: 90_000,
    });
    const list = await test.http
      .get(`/orders/${order.id}/payments`)
      .set(cashier.headers(branchId))
      .expect(200);
    const cash = apiSuccessSchema(paymentSchema.array())
      .parse(list.body)
      .data.find((payment) => payment.method === 'cash');
    expect(cash).toMatchObject({ amount: 89_700, roundingAmount: 300, changeAmount: 10_000 });
    expect(await drawerLines()).toEqual([{ kind: 'sale', amount: 90_000 }]);
  });

  it('counts a retried payment once', async () => {
    const order = await newOrder();
    const id = uuidv7();
    await pay(order, { id, amount: 30_000 }).expect(201);
    const again = await pay(order, { id, amount: 30_000 });
    expect(orderBody.parse(again.body).data.paidAmount).toBe(30_000);
  });

  it('refuses what the order or the branch cannot take', async () => {
    const order = await newOrder();
    expect(errorOf(await pay(order, { amount: 100_000 })).code).toBe('PAYMENT_EXCEEDS_DUE');
    expect(errorOf(await pay(order, { tendered: 50_000 })).code).toBe('CASH_TENDERED_TOO_LOW');
    expect(errorOf(await pay(order, { method: 'qr' })).code).toBe('PAYMENT_METHOD_UNAVAILABLE');
    await test.db
      .insert(branchPaymentMethods)
      .values({ branchId, method: 'ewallet', isEnabled: false });
    expect(errorOf(await pay(order, { method: 'ewallet' })).code).toBe(
      'PAYMENT_METHOD_UNAVAILABLE',
    );
    await pay(order, {}).expect(201);
    expect(errorOf(await pay(order, { amount: 1 })).code).toBe('ORDER_NOT_PAYABLE');
  });

  it('needs an open session on the device and the permission', async () => {
    const order = await newOrder();
    const other = await createDevice(test, branchId, 'Q1-P02');
    const elsewhere = await signInOnDevice(test, 'cashier', branchId, other.id);
    const noSession = await pay(order, {}, elsewhere);
    expect(noSession.status).toBe(409);
    expect(errorOf(noSession).code).toBe('CASH_SESSION_REQUIRED');
    const staff = await signInOnDevice(test, 'staff', branchId, device.id);
    expect(errorOf(await pay(order, {}, staff)).code).toBe('PERMISSION_DENIED');
  });
});
