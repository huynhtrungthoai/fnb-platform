import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  goodsReceiptSchema,
  ingredientSchema,
  orderSchema,
  stockCardSchema,
  stockCountSchema,
  stockMovementReportSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { SaleDeductionsService } from './sale-deductions.service.js';
import { saleDeductions, stockLevels, stockMovements } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/**
 * M6-17: one pass through the stock flow through the real endpoints — receipts at two prices
 * (moving average), a sale with a variant and an option deducted once by recipe, a stock count
 * closed into one adjustment — and the stock card and the movement report agree.
 */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let owner: TestSession;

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
  await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
  manager = await signInAs(test, 'manager', branchId);
  owner = await signInAs(test, 'owner', null);
});

/** Checks the status and parses the `{ data }` body. */
function ok<T>(
  response: { status: number; body: unknown },
  schema: { parse: (value: unknown) => { data: T } },
  status = 200,
): T {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return schema.parse(response.body).data;
}

async function level(ingredientId: string) {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(eq(stockLevels.ingredientId, ingredientId));
  return { quantity: row?.quantity ?? 0, avgCost: row?.avgCost ?? 0 };
}

describe('stock flow end to end (M6-17)', () => {
  it('receives, sells by recipe once, counts, and the card and report agree', async () => {
    const milk = ok(
      await test.http
        .post('/inventory/ingredients')
        .set(owner.headers(branchId))
        .send({
          code: 'NL-010',
          name: { vi: 'Sữa tươi' },
          baseUnit: { vi: 'ml' },
          units: [{ name: { vi: 'hộp' }, factor: 1000 }],
        }),
      apiSuccessSchema(ingredientSchema),
      201,
    );
    const boxId = milk.units[0]?.id ?? '';
    for (const [targetType, targetId, quantity] of [
      ['variant', menu.coffee.variants.l, 40],
      ['modifier', menu.coffee.extraShot.id, 10],
    ] as const) {
      await test.http
        .put('/inventory/recipes')
        .set(owner.headers(branchId))
        .send({ targetType, targetId, items: [{ ingredientId: milk.id, quantity }] })
        .expect(200);
    }

    // Two receipts at different prices: 2 boxes at 100,000, then 1,000 ml at 130 per ml.
    for (const line of [
      { ingredientId: milk.id, unitId: boxId, quantity: 2, unitPrice: 100_000 },
      { ingredientId: milk.id, unitId: null, quantity: 1000, unitPrice: 130 },
    ]) {
      const receipt = ok(
        await test.http
          .post('/inventory/goods-receipts')
          .set(manager.headers(branchId))
          .send({ id: uuidv7(), lines: [line] }),
        apiSuccessSchema(goodsReceiptSchema),
        201,
      );
      await test.http
        .post(`/inventory/goods-receipts/${receipt.id}/complete`)
        .set(manager.headers(branchId))
        .send({ payment: null })
        .expect(200);
    }
    // (200,000 + 130,000) ÷ 3,000 ml.
    expect(await level(milk.id)).toEqual({ quantity: 3000, avgCost: 110 });

    // Two large coffees with an extra shot: 2 × (40 + 10) ml.
    const line = coffeeLine(menu, 2);
    const order = ok(
      await test.http
        .post('/orders')
        .set(cashier.headers(branchId))
        .send({
          id: uuidv7(),
          invoiceNumber: invoiceNumber(device.code, 1),
          orderType: 'takeaway',
          lines: [line],
          catalogVersion: 0,
          calcVersion: CALC_VERSION,
          clientTotal: 90_000,
        }),
      apiSuccessSchema(orderSchema),
      201,
    );
    await test.http
      .post(`/orders/${order.id}/payments`)
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), method: 'cash', amount: order.total })
      .expect(201);
    const deductions = test.app.get(SaleDeductionsService);
    // The queued job raced by direct runs: the order is deducted once.
    await Promise.all([deductions.deduct(order.id), deductions.deduct(order.id)]);
    await deductions.deduct(order.id);
    const rows = await test.db
      .select()
      .from(saleDeductions)
      .where(eq(saleDeductions.orderId, order.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.totalCost).toBe(11_000);
    const sales = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.sourceId, order.id));
    expect(sales.map((row) => [row.kind, row.quantity])).toEqual([['sale', -100]]);
    expect(await level(milk.id)).toEqual({ quantity: 2900, avgCost: 110 });

    // A count finds 20 ml short and closes into one DC.
    const countId = uuidv7();
    await test.http
      .post('/inventory/stock-counts')
      .set(manager.headers(branchId))
      .send({ id: countId })
      .expect(201);
    await test.http
      .post(`/inventory/stock-counts/${countId}/counts`)
      .set(manager.headers(branchId))
      .send({ items: [{ ingredientId: milk.id, countedQuantity: 2880 }] })
      .expect(200);
    const closed = ok(
      await test.http
        .post(`/inventory/stock-counts/${countId}/close`)
        .set(manager.headers(branchId))
        .send({}),
      apiSuccessSchema(stockCountSchema),
    );
    expect(closed.adjustmentCode).toBe('DC-Q1-0001');
    expect(await level(milk.id)).toEqual({ quantity: 2880, avgCost: 110 });

    const today = await test.app.get(StockLedgerService).businessDate(branchId, new Date());
    const card = ok(
      await test.http
        .get(`/inventory/stock-card?ingredientId=${milk.id}&from=${today}&to=${today}`)
        .set(manager.headers(branchId)),
      apiSuccessSchema(stockCardSchema),
    );
    expect(card.lines.map((entry) => [entry.kind, entry.quantity, entry.balance])).toEqual([
      ['receipt', 2000, 2000],
      ['receipt', 1000, 3000],
      ['sale', -100, 2900],
      ['adjustment', -20, 2880],
    ]);
    const report = ok(
      await test.http
        .get(`/inventory/reports/stock-movements?from=${today}&to=${today}`)
        .set(manager.headers(branchId)),
      apiSuccessSchema(stockMovementReportSchema),
    );
    const row = report.rows.find((entry) => entry.ingredientId === milk.id);
    expect(row).toMatchObject({
      openingQuantity: card.openingQuantity,
      inQuantity: card.totalIn,
      outQuantity: -card.totalOut,
      closingQuantity: card.closingQuantity,
      saleQuantity: 100,
      adjustmentQuantity: -20,
      // 330,000 in; 100 × 110 sold and 20 × 110 short.
      inValue: 330_000,
      outValue: 13_200,
      closingValue: 316_800,
    });
  });
});
