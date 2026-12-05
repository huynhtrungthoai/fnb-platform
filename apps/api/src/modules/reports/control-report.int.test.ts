import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, controlReportSchema } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createReportShop, refundOrder, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { cashSessions } from '../cash/schema.js';
import { orders } from '../orders/schema.js';
import { refunds } from '../payments/schema.js';
import { syncCommands } from '../sync/schema.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M7-05: control reports (RPT-30 → 34). */

let test: TestApp;
let shop: ReportShop;

const body = apiSuccessSchema(controlReportSchema);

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

describe('GET /reports/control', () => {
  it('lists discounts, voids, refunds, cash differences and flagged records', async () => {
    const discounted = await sell(test, shop, {
      hotdogs: 2,
      discount: { kind: 'percent', percent: 10 },
    });
    const voided = await sell(test, shop, { hotdogs: 1, unpaid: true });
    await test.http
      .post(`/orders/${voided.id}/void`)
      .set(shop.manager.headers(shop.branchId))
      .send({ reason: 'Khách đổi ý' })
      .expect(200);
    const refunded = await sell(test, shop, { coffees: 1 });
    const refundId = await refundOrder(test, shop, refunded.id, null);
    // D-66 flag on the refund, a pricing flag on an order and a flagged command (RPT-34).
    await test.db
      .update(refunds)
      .set({ flags: ['REFUND_EXCEEDS_PAID'] })
      .where(eq(refunds.id, refundId));
    await test.db
      .update(orders)
      .set({ flags: ['TOTAL_MISMATCH'], computedTotal: 80_000 })
      .where(eq(orders.id, discounted.id));
    await test.db.insert(syncCommands).values({
      id: uuidv7(),
      branchId: shop.branchId,
      deviceId: shop.device.id,
      seq: 99,
      type: 'cash.pay_in_out',
      occurredAt: new Date(),
      payload: {},
      outcome: 'flagged',
      flags: ['OFFLINE_PERMISSION_VIOLATION'],
    });
    await test.db
      .update(cashSessions)
      .set({
        status: 'approved',
        closedAt: new Date(),
        closedBy: shop.cashier.userId,
        expectedAmount: 635_000,
        countedAmount: 600_000,
        difference: -35_000,
      })
      .where(eq(cashSessions.id, shop.sessionId));

    const response = await test.http
      .get(`/reports/control?from=${shop.today}&to=${shop.today}`)
      .set(shop.manager.headers(shop.branchId))
      .expect(200);
    const data = body.parse(response.body).data;
    expect(data.discounts).toEqual([
      expect.objectContaining({
        orderId: discounted.id,
        target: 'order',
        amount: 9_000,
        reason: 'Khách quen',
        actor: expect.objectContaining({ id: shop.manager.userId }),
        isOffline: false,
      }),
    ]);
    expect(data.voids).toEqual([
      expect.objectContaining({
        orderId: voided.id,
        target: 'order',
        amount: 45_000,
        isAfterKitchen: false,
        reason: 'Khách đổi ý',
      }),
    ]);
    expect(data.refunds).toEqual([
      expect.objectContaining({
        refundId,
        orderId: refunded.id,
        amount: 45_000,
        isFull: true,
        flags: ['REFUND_EXCEEDS_PAID'],
      }),
    ]);
    expect(data.cashDifferences).toEqual([
      expect.objectContaining({ sessionId: shop.sessionId, difference: -35_000, counted: 600_000 }),
    ]);
    expect(data.flagged.map((row) => [row.source, row.flags])).toEqual(
      expect.arrayContaining([
        ['order', ['TOTAL_MISMATCH']],
        ['refund', ['REFUND_EXCEEDS_PAID']],
        ['command', ['OFFLINE_PERMISSION_VIOLATION']],
      ]),
    );
    expect(data.flagged).toHaveLength(3);
    expect(data.totals).toEqual({
      discount: 9_000,
      voided: 45_000,
      voidedAfterKitchen: 0,
      refund: 45_000,
      cashDifference: -35_000,
      cashShortage: -35_000,
      flaggedCount: 3,
    });
  });

  it('is closed to a cashier', async () => {
    await test.http
      .get(`/reports/control?from=${shop.today}&to=${shop.today}`)
      .set(shop.cashier.headers(shop.branchId))
      .expect(403);
  });
});
