import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, branchComparisonSchema, dashboardSchema } from '@fnb/contract';

import { signInAs } from '../../test/auth-helpers.js';
import { createReportShop, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { cashSessions } from '../cash/schema.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M7-02: dashboard and branch comparison (RPT-01 → 04, CORE-04). */

let test: TestApp;
let q1: ReportShop;
let q3: ReportShop;

const dashboardBody = apiSuccessSchema(dashboardSchema);
const comparisonBody = apiSuccessSchema(branchComparisonSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  q1 = await createReportShop(test, 'Q1');
  q3 = await createReportShop(test, 'Q3', q1.menu);
});

describe('GET /reports/dashboard (M7-02)', () => {
  it('shows today of the working branch with the hours, best sellers and open sessions', async () => {
    await sell(test, q1, { hotdogs: 2, guestCount: 2, orderType: 'dine_in' });
    await sell(test, q1, { coffees: 1, method: 'card' });
    await sell(test, q1, { hotdogs: 1, unpaid: true });
    await sell(test, q3, { hotdogs: 5 });
    const data = dashboardBody.parse(
      (await test.http.get('/reports/dashboard').set(q1.manager.headers(q1.branchId)).expect(200))
        .body,
    ).data;
    expect(data.businessDate).toBe(q1.today);
    expect(data.today).toMatchObject({
      net: 135_000,
      orderCount: 2,
      averageOrder: 67_500,
      guestCount: 2,
      voidedAfterKitchen: 0,
    });
    expect(data.yesterday.orderCount).toBe(0);
    expect(data.hourly.reduce((sum, row) => sum + row.net, 0)).toBe(135_000);
    expect(data.topProducts[0]).toMatchObject({ quantity: 2 });
    expect(data.branches.map((row) => row.branch.code)).toEqual(['Q1']);
    expect(data.openOrderCount).toBe(1);
    expect(data.sessions).toEqual([
      expect.objectContaining({
        branch: expect.objectContaining({ code: 'Q1' }),
        amount: 135_000,
        // 500,000 float + 90,000 in cash; the card payment goes to the bank.
        expectedCash: 590_000,
        rejectedCount: 0,
      }),
    ]);
  });

  it('combines every branch only with report.all_branches', async () => {
    await sell(test, q1, { hotdogs: 1 });
    await sell(test, q3, { hotdogs: 2 });
    await test.http
      .get('/reports/dashboard/all-branches')
      .set(q1.manager.headers(q1.branchId))
      .expect(403);
    const accountant = await signInAs(test, 'accountant', null);
    const data = dashboardBody.parse(
      (
        await test.http
          .get('/reports/dashboard/all-branches')
          .set(accountant.headers(q1.branchId))
          .expect(200)
      ).body,
    ).data;
    expect(data.today.net).toBe(135_000);
    expect(data.branches.map((row) => [row.branch.code, row.today.net])).toEqual([
      ['Q1', 45_000],
      ['Q3', 90_000],
    ]);
    expect(data.sessions.map((row) => row.branch.code).sort()).toEqual(['Q1', 'Q3']);
  });

  it('is closed to a cashier', async () => {
    await test.http.get('/reports/dashboard').set(q1.cashier.headers(q1.branchId)).expect(403);
  });
});

describe('GET /reports/branches (M7-02, RPT-03)', () => {
  it('compares the branches of one day and lists only the working branch without all_branches', async () => {
    await sell(test, q1, { hotdogs: 2, discount: { kind: 'amount', amount: 10_000 } });
    await sell(test, q1, { coffees: 1, method: 'card' });
    await sell(test, q3, { hotdogs: 1 });
    await test.db
      .update(cashSessions)
      .set({ status: 'approved', difference: -20_000, countedAmount: 1, expectedAmount: 1 })
      .where(eq(cashSessions.id, q3.sessionId));
    const own = comparisonBody.parse(
      (
        await test.http
          .get(`/reports/branches?date=${q1.today}`)
          .set(q1.manager.headers(q1.branchId))
          .expect(200)
      ).body,
    ).data;
    expect(own.rows.map((row) => row.branch.code)).toEqual(['Q1']);
    expect(own.rows[0]).toMatchObject({
      figures: { net: 125_000, orderCount: 2, cash: 80_000, nonCash: 45_000, discount: 10_000 },
      state: 'open',
    });

    const accountant = await signInAs(test, 'accountant', null);
    const all = comparisonBody.parse(
      (
        await test.http
          .get(`/reports/branches?date=${q1.today}`)
          .set(accountant.headers(q1.branchId))
          .expect(200)
      ).body,
    ).data;
    expect(all.rows.map((row) => [row.branch.code, row.state, row.figures.cashDifference])).toEqual(
      [
        ['Q1', 'open', 0],
        ['Q3', 'difference', -20_000],
      ],
    );
    expect(all.total).toMatchObject({ net: 170_000, orderCount: 3, cashDifference: -20_000 });
  });
});
