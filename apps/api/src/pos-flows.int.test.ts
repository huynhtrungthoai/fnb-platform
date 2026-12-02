import { and, count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  apiSuccessSchema,
  cashSessionReportSchema,
  orderSchema,
  syncPushResultSchema,
} from '@fnb/contract';
import {
  CALC_VERSION,
  calculateTotals,
  cashPaymentRounding,
  pricingSettingsFromBranch,
} from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { cashEntries } from './modules/cash/schema.js';
import { orders } from './modules/orders/schema.js';
import { payments } from './modules/payments/schema.js';
import { createBranch, signInAs } from './test/auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  hotdogLine,
  invoiceNumber,
  seedTestMenu,
  signInOnDevice,
} from './test/pos-helpers.js';
import { createTestApp } from './test/test-app.js';

import type { TestSession } from './test/auth-helpers.js';
import type { TestMenu } from './test/pos-helpers.js';
import type { TestApp } from './test/test-app.js';
import type { Discount, OrderLine, Surcharge, SyncCommand } from '@fnb/contract';

/**
 * M3-30: integration of the POS money paths end to end, against the test database.
 *  - totals: what `pos-core` computes on the device is what the server stores, with a branch
 *    service charge, discounts and surcharges; a wrong online total is refused, an offline one
 *    is kept and flagged;
 *  - idempotency: a whole offline shift pushed twice is applied once;
 *  - shift reconciliation: the expected cash of the session equals the money moved in the drawer,
 *    and a count that matches closes it with no difference.
 */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let seq = 0;
let invoice = 0;

const SERVICE_CHARGE = 5;
const settings = pricingSettingsFromBranch({
  serviceChargePercent: SERVICE_CHARGE,
  taxRatePercent: 0,
});

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  const owner = await signInAs(test, 'owner', null);
  await test.http
    .put(`/branches/${branchId}/settings`)
    .set(owner.headers(branchId))
    .send({ serviceChargePercent: SERVICE_CHARGE, cashRoundingStep: 1_000 })
    .expect(200);
  device = await createDevice(test, branchId, 'Q1-P01');
  menu = await seedTestMenu(test);
  cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
  manager = await signInAs(test, 'manager', branchId);
  seq = 0;
  invoice = 0;
});

function command(type: string, aggregateId: string | null, payload: Record<string, unknown>) {
  seq += 1;
  const result: SyncCommand = {
    id: uuidv7(),
    seq,
    type,
    aggregateId,
    occurredAt: new Date().toISOString(),
    catalogVersion: 0,
    calcVersion: CALC_VERSION,
    payload: { actorUserId: cashier.userId, ...payload },
  };
  return result;
}

async function push(commands: SyncCommand[]) {
  const response = await test.http
    .post('/sync/push')
    .set(cashier.headers(branchId))
    .send({ commands });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return apiSuccessSchema(syncPushResultSchema).parse(response.body).data;
}

async function orderOf(id: string) {
  const response = await test.http.get(`/orders/${id}`).set(manager.headers(branchId)).expect(200);
  return apiSuccessSchema(orderSchema).parse(response.body).data;
}

/** A cart as the POS sends it, with the total `pos-core` gives on the device. */
function cart(lines: OrderLine[], orderDiscount: Discount | null, surcharges: Surcharge[]) {
  const totals = calculateTotals({ lines, orderDiscount, surcharges, settings });
  invoice += 1;
  return {
    id: uuidv7(),
    invoiceNumber: invoiceNumber(device.code, invoice),
    orderType: 'takeaway' as const,
    lines,
    surcharges,
    clientTotal: totals.total,
    totals,
  };
}

describe('totals (12 "Kiểm chứng ở server")', () => {
  it('stores what pos-core computes, refuses a wrong online total and flags a wrong offline one', async () => {
    const discounted = hotdogLine(menu, 2);
    discounted.discount = { kind: 'percent', percent: 10 };
    const box: Surcharge = { id: uuidv7(), label: 'Phí hộp', amount: 3_000, isTaxable: false };
    const sample = cart([discounted, coffeeLine(menu, 1)], { kind: 'amount', amount: 7_000 }, [
      box,
    ]);
    // The discounts are set by their own commands after the cart (POS-10, 11), as the POS does.
    const plain = cart([{ ...discounted, discount: null }, coffeeLine(menu, 1)], null, [box]);
    const created = await test.http.post('/orders').set(cashier.headers(branchId)).send({
      id: sample.id,
      invoiceNumber: sample.invoiceNumber,
      orderType: 'takeaway',
      lines: plain.lines,
      surcharges: plain.surcharges,
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: plain.clientTotal,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const [line] = plain.lines;
    await test.http
      .put(`/orders/${sample.id}/items/${line?.id ?? ''}/discount`)
      .set(cashier.headers(branchId))
      .send({ discount: { kind: 'percent', percent: 10 }, reason: 'Khách quen' })
      .expect(200);
    const afterOrderDiscount = await test.http
      .put(`/orders/${sample.id}/discount`)
      .set(cashier.headers(branchId))
      .send({
        discount: { kind: 'amount', amount: 7_000 },
        reason: 'Khách quen',
        clientTotal: sample.clientTotal,
      });
    expect(afterOrderDiscount.status, JSON.stringify(afterOrderDiscount.body)).toBe(200);
    const stored = await orderOf(sample.id);
    expect(stored).toMatchObject({
      itemsGross: sample.totals.itemsGross,
      itemDiscount: sample.totals.itemDiscount,
      orderDiscountAmount: sample.totals.orderDiscount,
      serviceCharge: sample.totals.serviceCharge,
      surchargeTotal: sample.totals.surchargeTotal,
      total: sample.clientTotal,
      computedTotal: sample.clientTotal,
      flags: [],
    });
    expect(sample.totals.serviceCharge).toBeGreaterThan(0);

    const wrong = cart([hotdogLine(menu)], null, []);
    const refused = await test.http
      .post('/orders')
      .set(cashier.headers(branchId))
      .send({
        id: wrong.id,
        invoiceNumber: wrong.invoiceNumber,
        orderType: 'takeaway',
        lines: wrong.lines,
        catalogVersion: 0,
        calcVersion: CALC_VERSION,
        clientTotal: wrong.clientTotal + 1_000,
      });
    expect(refused.status).toBe(409);
    expect(apiErrorSchema.parse(refused.body).error.code).toBe('ORDER_TOTAL_MISMATCH');

    // Offline the bill was already printed: the device's number is kept and flagged (RPT-34).
    const offline = cart([hotdogLine(menu)], null, []);
    const results = await push([
      command('order.create', offline.id, {
        id: offline.id,
        invoiceNumber: offline.invoiceNumber,
        orderType: 'takeaway',
        lines: offline.lines,
        clientTotal: offline.clientTotal - 2_000,
      }),
    ]);
    expect(results.results[0]).toMatchObject({
      outcome: 'flagged',
      errorCode: 'ORDER_TOTAL_MISMATCH',
    });
    expect(await orderOf(offline.id)).toMatchObject({
      total: offline.clientTotal - 2_000,
      computedTotal: offline.clientTotal,
      flags: ['ORDER_TOTAL_MISMATCH'],
    });
  });
});

describe('an offline shift, pushed twice, reconciled', () => {
  it('applies each command once and closes with the expected cash counted', async () => {
    const sessionId = uuidv7();
    const opening = 500_000;
    const sale = cart([hotdogLine(menu), coffeeLine(menu)], null, []);
    const due = sale.clientTotal;
    const rounding = cashPaymentRounding(
      { method: 'cash', amount: due, due },
      { step: 1_000, mode: 'up' },
    );
    const tip = 10_000;
    const second = cart([hotdogLine(menu, 2)], null, []);
    const commands = [
      command('cash_session.open', sessionId, { id: sessionId, openingFloat: opening }),
      command('order.create', sale.id, {
        id: sale.id,
        invoiceNumber: sale.invoiceNumber,
        orderType: 'takeaway',
        lines: sale.lines,
        clientTotal: sale.clientTotal,
      }),
      command('payment.create', sale.id, {
        id: uuidv7(),
        method: 'cash',
        amount: due,
        tendered: 200_000,
        tipAmount: tip,
        roundingAmount: rounding,
        cashSessionId: sessionId,
        queueNumber: 1,
      }),
      command('order.print', sale.id, { id: uuidv7(), kind: 'bill', openedDrawer: true }),
      command('order.create', second.id, {
        id: second.id,
        invoiceNumber: second.invoiceNumber,
        orderType: 'takeaway',
        lines: second.lines,
        clientTotal: second.clientTotal,
      }),
      command('payment.create', second.id, {
        id: uuidv7(),
        method: 'card',
        amount: second.clientTotal,
        reference: 'POS 42',
        cashSessionId: sessionId,
        queueNumber: 2,
      }),
      command('cash_session.movement', sessionId, {
        id: uuidv7(),
        kind: 'pay_out',
        amount: 100_000,
        reason: 'Mua đá',
      }),
    ];
    const expected = opening + due + rounding + tip - 100_000;
    commands.push(
      command('cash_session.close', sessionId, {
        countedAmount: expected,
        note: null,
        lastSeq: seq,
      }),
    );

    const first = await push(commands);
    expect(first.results.map((result) => result.outcome)).toEqual(commands.map(() => 'accepted'));
    const again = await push(commands);
    expect(again.results).toEqual(first.results);
    expect(again.contiguousSeq).toBe(commands.length);

    // Applied once: one row per payment, one sale line and one tip line in the drawer.
    const [paymentRows] = await test.db
      .select({ total: count() })
      .from(payments)
      .where(eq(payments.orderId, sale.id));
    expect(paymentRows?.total).toBe(1);
    const drawerLines = await test.db
      .select()
      .from(cashEntries)
      .where(eq(cashEntries.cashSessionId, sessionId));
    expect(drawerLines.map((line) => line.kind).sort()).toEqual(['pay_out', 'sale', 'tip']);
    expect(drawerLines.reduce((sum, line) => sum + line.amount, 0)).toBe(expected - opening);
    const [orderRows] = await test.db
      .select({ total: count() })
      .from(orders)
      .where(and(eq(orders.branchId, branchId)));
    expect(orderRows?.total).toBe(2);

    const report = await test.http
      .get(`/cash-sessions/${sessionId}`)
      .set(manager.headers(branchId))
      .expect(200);
    const data = apiSuccessSchema(cashSessionReportSchema).parse(report.body).data;
    expect(data).toMatchObject({
      orderCount: 2,
      revenue: due + second.clientTotal,
      tips: tip,
      payOut: 100_000,
      expectedCash: expected,
      session: {
        status: 'pending_approval',
        expectedAmount: expected,
        countedAmount: expected,
        difference: 0,
      },
    });
    expect(data.byMethod).toEqual(
      expect.arrayContaining([
        { method: 'cash', amount: due },
        { method: 'card', amount: second.clientTotal },
      ]),
    );
    await test.http
      .post(`/cash-sessions/${sessionId}/approve`)
      .set(manager.headers(branchId))
      .send({ note: 'Khớp' })
      .expect(200);
  });
});
