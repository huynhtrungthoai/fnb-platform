import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  consumptionVarianceSchema,
  orderSchema,
  stockMovementReportSchema,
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
import { ingredients, saleDeductions } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Order } from '@fnb/contract';

/** M6-16: the stock movement (INV-45) and consumption variance (INV-46) reports. */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let refunder: TestSession;
let breadId: string;
let sausageId: string;
let today: string;

const movementsBody = apiSuccessSchema(stockMovementReportSchema);
const varianceBody = apiSuccessSchema(consumptionVarianceSchema);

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
  refunder = await signInOnDevice(test, 'manager', branchId, device.id);
  const owner = await signInAs(test, 'owner', null);
  const [bread, sausage] = await test.db
    .insert(ingredients)
    .values([
      { code: 'NL-002', name: { vi: 'Bánh mì' }, baseUnit: { vi: 'cái' } },
      { code: 'NL-001', name: { vi: 'Xúc xích' }, baseUnit: { vi: 'cái' } },
    ])
    .returning({ id: ingredients.id });
  breadId = bread?.id ?? '';
  sausageId = sausage?.id ?? '';
  await test.http
    .put('/inventory/recipes')
    .set(owner.headers(branchId))
    .send({
      targetType: 'product',
      targetId: menu.hotdog.id,
      items: [
        { ingredientId: breadId, quantity: 1 },
        { ingredientId: sausageId, quantity: 1 },
      ],
    })
    .expect(200);
  const ledger = test.app.get(StockLedgerService);
  today = await ledger.businessDate(branchId, new Date());
  const warehouse = await test.app.get(WarehousesService).defaultFor(branchId);
  const receive = (businessDate: string, entries: { id: string; quantity: number }[]) =>
    test.db.transaction((tx) =>
      ledger.post(tx, {
        branchId,
        warehouseId: warehouse.id,
        sourceType: 'goods_receipt',
        sourceId: uuidv7(),
        sourceCode: null,
        occurredAt: new Date(`${businessDate}T03:00:00Z`),
        businessDate,
        createdBy: null,
        entries: entries.map((entry) => ({
          ingredientId: entry.id,
          kind: 'receipt' as const,
          quantity: entry.quantity,
          unitCost: entry.id === breadId ? 2800 : 6000,
        })),
      }),
    );
  // Opening stock from an earlier day, then a receipt in the period.
  await receive('2000-01-01', [
    { id: breadId, quantity: 10 },
    { id: sausageId, quantity: 10 },
  ]);
  await receive(today, [{ id: breadId, quantity: 10 }]);
});

async function paidOrder(quantity: number): Promise<Order> {
  const line = hotdogLine(menu, quantity);
  const created = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id: uuidv7(),
      invoiceNumber: invoiceNumber(device.code, 1),
      orderType: 'takeaway',
      lines: [line],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: line.unitPrice * quantity,
    })
    .expect(201);
  const order = apiSuccessSchema(orderSchema).parse(created.body).data;
  await test.http
    .post(`/orders/${order.id}/payments`)
    .set(cashier.headers(branchId))
    .send({ id: uuidv7(), method: 'cash', amount: order.total })
    .expect(201);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const [row] = await test.db
      .select()
      .from(saleDeductions)
      .where(eq(saleDeductions.orderId, order.id));
    if (row) {
      return order;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('the order was never deducted');
}

/** Sells 3 hot dogs, refunds 1 without returning it, writes off 1 bread, counts 1 bread short. */
async function runPeriod() {
  const order = await paidOrder(3);
  await test.http
    .post(`/orders/${order.id}/refunds`)
    .set(refunder.headers(branchId))
    .send({
      id: uuidv7(),
      items: [{ itemId: order.lines[0]?.id, quantity: 1 }],
      reason: 'Khách đổi ý',
      returnToStock: false,
    })
    .expect(201);
  await test.http
    .post('/inventory/stock-issues')
    .set(manager.headers(branchId))
    .send({ id: uuidv7(), reason: 'expired', lines: [{ ingredientId: breadId, quantity: 1 }] })
    .expect(201);
  const countId = uuidv7();
  await test.http
    .post('/inventory/stock-counts')
    .set(manager.headers(branchId))
    .send({ id: countId })
    .expect(201);
  // Book: 10 + 10 − 3 − 1 = 16 bread; 15 counted.
  await test.http
    .post(`/inventory/stock-counts/${countId}/counts`)
    .set(manager.headers(branchId))
    .send({ items: [{ ingredientId: breadId, countedQuantity: 15 }] })
    .expect(200);
  await test.http
    .post(`/inventory/stock-counts/${countId}/close`)
    .set(manager.headers(branchId))
    .send({})
    .expect(200);
}

describe('inventory reports (INV-45, 46)', () => {
  it('gives opening, movements by kind and closing, with values only for view_cost', async () => {
    await runPeriod();
    const report = movementsBody.parse(
      (
        await test.http
          .get(`/inventory/reports/stock-movements?from=${today}&to=${today}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(report.rows.map((row) => row.code)).toEqual(['NL-001', 'NL-002']);
    expect(report.rows[1]).toMatchObject({
      openingQuantity: 10,
      receiptQuantity: 10,
      saleQuantity: 3,
      issueQuantity: 1,
      adjustmentQuantity: -1,
      reversalQuantity: 0,
      refundReturnQuantity: 0,
      inQuantity: 10,
      outQuantity: 5,
      closingQuantity: 15,
      openingValue: 28_000,
      inValue: 28_000,
      outValue: 14_000,
      closingValue: 42_000,
    });
    expect(report.rows[0]).toMatchObject({ openingQuantity: 10, saleQuantity: 3 });
    expect(report.rows[0]?.closingQuantity).toBe(7);
    expect(report.totals).toEqual({
      openingValue: 88_000,
      inValue: 28_000,
      outValue: 32_000,
      closingValue: 84_000,
    });

    const keeper = await signInAs(test, 'stock_keeper', branchId);
    const hidden = movementsBody.parse(
      (
        await test.http
          .get(`/inventory/reports/stock-movements?from=${today}&to=${today}`)
          .set(keeper.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(hidden.totals).toBeNull();
    expect(hidden.rows[1]).toMatchObject({ closingQuantity: 15, closingValue: null });
  });

  it('compares recipe consumption with write-offs, refund waste and the count', async () => {
    await runPeriod();
    const report = varianceBody.parse(
      (
        await test.http
          .get(`/inventory/reports/consumption-variance?from=${today}&to=${today}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(report.countCodes).toEqual(['KK-Q1-0001']);
    expect(report.rows.find((row) => row.ingredientId === breadId)).toMatchObject({
      theoreticalQuantity: 2,
      refundWasteQuantity: 1,
      writeOffQuantity: 1,
      countDifferenceQuantity: -1,
      actualQuantity: 5,
      varianceQuantity: 3,
      variancePercent: 150,
      theoreticalValue: 5600,
      varianceValue: 8400,
    });
    expect(report.rows.find((row) => row.ingredientId === sausageId)).toMatchObject({
      theoreticalQuantity: 2,
      refundWasteQuantity: 1,
      writeOffQuantity: 0,
      countDifferenceQuantity: 0,
      actualQuantity: 3,
      variancePercent: 50,
    });
    expect(report.totals).toEqual({ theoreticalValue: 17_600, varianceValue: 14_400 });
  });

  it('refuses a backwards or too long period', async () => {
    await test.http
      .get('/inventory/reports/stock-movements?from=2026-12-05&to=2026-12-01')
      .set(manager.headers(branchId))
      .expect(400);
    await test.http
      .get('/inventory/reports/consumption-variance?from=2025-01-01&to=2026-12-01')
      .set(manager.headers(branchId))
      .expect(400);
    await test.http
      .get(`/inventory/reports/stock-movements?from=${today}&to=${today}`)
      .set(cashier.headers(branchId))
      .expect(403);
    // M7-01: the reports need report.inventory, which the kitchen does not hold.
    const kitchen = await signInAs(test, 'kitchen', branchId);
    await test.http
      .get(`/inventory/reports/stock-movements?from=${today}&to=${today}`)
      .set(kitchen.headers(branchId))
      .expect(403);
  });
});
