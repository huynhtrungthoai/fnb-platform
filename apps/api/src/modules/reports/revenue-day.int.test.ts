import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { addDaysToDate } from '@fnb/contract';

import { createReportShop, refundOrder, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { orders } from '../orders/schema.js';
import { SalesQueries } from './sales-queries.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M7-01: the revenue day of an order and the query layer read by business day. */

let test: TestApp;
let shop: ReportShop;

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

describe('revenue day', () => {
  it('stores the business day of the payment that settles the order', async () => {
    const paid = await sell(test, shop, { hotdogs: 1 });
    const unpaid = await sell(test, shop, { hotdogs: 1, unpaid: true });
    const rows = await test.db
      .select({ id: orders.id, paidBusinessDate: orders.paidBusinessDate })
      .from(orders);
    expect(rows.find((row) => row.id === paid.id)?.paidBusinessDate).toBe(shop.today);
    expect(rows.find((row) => row.id === unpaid.id)?.paidBusinessDate).toBeNull();
  });
});

describe('SalesQueries', () => {
  it('counts paid orders on their revenue day and refunds on theirs', async () => {
    const first = await sell(test, shop, {
      hotdogs: 2,
      discount: { kind: 'amount', amount: 10_000 },
    });
    await sell(test, shop, { coffees: 1, method: 'card' });
    await sell(test, shop, { hotdogs: 1, unpaid: true });
    await refundOrder(test, shop, first.id, [{ itemId: first.lineIds[0] ?? '', quantity: 1 }]);
    const queries = test.app.get(SalesQueries);
    const today = { branchIds: [shop.branchId], from: shop.today, to: shop.today };
    const breakdown = await queries.breakdown(today);
    expect(breakdown).toMatchObject({ orderCount: 2, gross: 135_000, discount: 10_000 });
    expect(breakdown.net).toBe(125_000 - breakdown.refund);
    expect(await queries.breakdown({ ...today, orderType: 'delivery' })).toMatchObject({
      orderCount: 0,
      net: 0,
    });
    const yesterday = addDaysToDate(shop.today, -1);
    expect(await queries.breakdown({ ...today, from: yesterday, to: yesterday })).toMatchObject({
      orderCount: 0,
    });
    expect(await queries.paymentsByMethod(today)).toEqual(
      expect.arrayContaining([
        { key: 'cash', amount: 80_000, count: 1 },
        { key: 'card', amount: 45_000, count: 1 },
      ]),
    );
    expect(await queries.breakdown({ ...today, branchIds: [] })).toMatchObject({ orderCount: 0 });
  });
});
