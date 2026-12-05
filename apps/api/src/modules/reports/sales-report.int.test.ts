import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { addDaysToDate, apiSuccessSchema, salesReportSchema } from '@fnb/contract';

import { signInAs } from '../../test/auth-helpers.js';
import { createReportShop, refundOrder, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { weekdayCounts } from './sales-report.service.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M7-03: revenue reports (RPT-10 → 15). */

let test: TestApp;
let shop: ReportShop;

const body = apiSuccessSchema(salesReportSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  shop = await createReportShop(test, 'Q1');
});

const report = async (query: string, session = shop.manager) =>
  body.parse(
    (await test.http.get(`/reports/sales?${query}`).set(session.headers(shop.branchId)).expect(200))
      .body,
  ).data;

describe('GET /reports/sales', () => {
  it('breaks revenue down into gross, discounts, refunds and net, with every view', async () => {
    const first = await sell(test, shop, {
      hotdogs: 2,
      discount: { kind: 'amount', amount: 10_000 },
      orderType: 'dine_in',
      guestCount: 3,
    });
    await sell(test, shop, { coffees: 1, method: 'card' });
    await refundOrder(test, shop, first.id, [{ itemId: first.lineIds[0] ?? '', quantity: 1 }]);
    const data = await report(`from=${shop.today}&to=${shop.today}&compare=true`);
    expect(data.summary).toMatchObject({
      orderCount: 2,
      guestCount: 3,
      gross: 135_000,
      discount: 10_000,
      net: 125_000 - data.summary.refund,
      collected: 125_000,
      tip: 0,
    });
    expect(data.summary.refund).toBeGreaterThan(0);
    expect(data.previous).toMatchObject({ orderCount: 0, net: 0 });
    expect(data.series).toEqual([{ period: shop.today, net: data.summary.net, orderCount: 2 }]);
    expect(data.byOrderType.find((row) => row.orderType === 'takeaway')).toEqual({
      orderType: 'takeaway',
      net: 45_000,
      orderCount: 1,
    });
    expect(data.byPaymentMethod).toEqual([
      expect.objectContaining({ method: 'cash', amount: 80_000, refund: data.summary.refund }),
      expect.objectContaining({ method: 'card', amount: 45_000, refund: 0 }),
    ]);
    expect(data.bySession).toEqual([
      expect.objectContaining({ sessionId: shop.sessionId, amount: 125_000, paymentCount: 2 }),
    ]);
    // The cashier took the money; the manager gave the refund.
    expect(data.byCashier).toEqual([
      expect.objectContaining({
        cashier: expect.objectContaining({ id: shop.cashier.userId }),
        amount: 125_000,
        paymentCount: 2,
        refund: 0,
      }),
      expect.objectContaining({
        cashier: expect.objectContaining({ id: shop.manager.userId }),
        amount: 0,
        refund: data.summary.refund,
      }),
    ]);
    expect(data.byHour.reduce((sum, row) => sum + row.net, 0)).toBe(125_000);
    expect(data.byWeekday).toHaveLength(7);
    expect(data.byWeekday.reduce((sum, row) => sum + row.dayCount, 0)).toBe(1);
    expect(data.byBranch).toEqual([expect.objectContaining({ net: data.summary.net })]);
  });

  it('filters by order type and groups the series by month', async () => {
    await sell(test, shop, { hotdogs: 1, orderType: 'delivery' });
    await sell(test, shop, { hotdogs: 1 });
    const from = addDaysToDate(shop.today, -40);
    const data = await report(`from=${from}&to=${shop.today}&orderType=delivery&groupBy=month`);
    expect(data.summary.orderCount).toBe(1);
    expect(data.series).toHaveLength(1);
    expect(data.series[0]?.period.endsWith('-01')).toBe(true);
  });

  it('refuses a backwards or too long period, all branches without the permission, a cashier', async () => {
    await test.http
      .get(`/reports/sales?from=${shop.today}&to=${addDaysToDate(shop.today, -1)}`)
      .set(shop.manager.headers(shop.branchId))
      .expect(400);
    await test.http
      .get(`/reports/sales?from=${addDaysToDate(shop.today, -400)}&to=${shop.today}`)
      .set(shop.manager.headers(shop.branchId))
      .expect(400);
    await test.http
      .get(`/reports/sales?from=${shop.today}&to=${shop.today}&scope=all`)
      .set(shop.manager.headers(shop.branchId))
      .expect(403);
    await test.http
      .get(`/reports/sales?from=${shop.today}&to=${shop.today}`)
      .set(shop.cashier.headers(shop.branchId))
      .expect(403);
    const accountant = await signInAs(test, 'accountant', null);
    const all = await report(`from=${shop.today}&to=${shop.today}&scope=all`, accountant);
    expect(all.branches.map((branch) => branch.code)).toEqual(['Q1']);
  });
});

describe('weekdayCounts', () => {
  it('counts each ISO weekday of a period', () => {
    // 2026-11-30 is a Monday.
    const counts = weekdayCounts('2026-11-30', '2026-12-13');
    expect([...counts.entries()].sort()).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
      [4, 2],
      [5, 2],
      [6, 2],
      [7, 2],
    ]);
  });
});
