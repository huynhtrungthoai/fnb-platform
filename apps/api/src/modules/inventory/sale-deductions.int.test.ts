import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, orderSchema, saleCostSchema, syncPushResultSchema } from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { SaleDeductionsService } from './sale-deductions.service.js';
import {
  ingredients,
  saleConsumptions,
  saleDeductions,
  stockLevels,
  stockMovements,
} from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Order, OrderLine, SyncCommand } from '@fnb/contract';

/** M6-08: stock deducted by recipe when an order is paid, once (INV-30, 33, 34). */

let test: TestApp;
let deductions: SaleDeductionsService;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let owner: TestSession;
let manager: TestSession;
let breadId: string;
let sausageId: string;
let milkId: string;
let counter = 0;

const orderBody = apiSuccessSchema(orderSchema);

beforeAll(async () => {
  test = await createTestApp();
  deductions = test.app.get(SaleDeductionsService);
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  counter = 0;
  branchId = await createBranch(test, 'Q1');
  device = await createDevice(test, branchId, 'Q1-P01');
  menu = await seedTestMenu(test);
  cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
  await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
  owner = await signInAs(test, 'owner', null);
  manager = await signInAs(test, 'manager', branchId);
  const [bread, sausage, milk] = await test.db
    .insert(ingredients)
    .values([
      { code: 'NL-002', name: { vi: 'Bánh mì' }, baseUnit: { vi: 'cái' } },
      { code: 'NL-001', name: { vi: 'Xúc xích' }, baseUnit: { vi: 'cái' } },
      { code: 'NL-010', name: { vi: 'Sữa đặc' }, baseUnit: { vi: 'ml' } },
    ])
    .returning({ id: ingredients.id });
  breadId = bread?.id ?? '';
  sausageId = sausage?.id ?? '';
  milkId = milk?.id ?? '';
  await saveRecipe('product', menu.hotdog.id, [
    { ingredientId: breadId, quantity: 1 },
    { ingredientId: sausageId, quantity: 1, wastePercent: 2.5 },
  ]);
  await saveRecipe('variant', menu.coffee.variants.l, [{ ingredientId: milkId, quantity: 40 }]);
  await saveRecipe('modifier', menu.coffee.extraShot.id, [{ ingredientId: milkId, quantity: 10 }]);
  const warehouse = await test.app.get(WarehousesService).defaultFor(branchId);
  await test.db.transaction((tx) =>
    test.app.get(StockLedgerService).post(tx, {
      branchId,
      warehouseId: warehouse.id,
      sourceType: 'goods_receipt',
      sourceId: uuidv7(),
      sourceCode: null,
      occurredAt: new Date(),
      businessDate: '2026-12-05',
      createdBy: null,
      entries: [
        { ingredientId: breadId, kind: 'receipt', quantity: 100, unitCost: 2800 },
        { ingredientId: sausageId, kind: 'receipt', quantity: 100, unitCost: 6200 },
        { ingredientId: milkId, kind: 'receipt', quantity: 1000, unitCost: 100 },
      ],
    }),
  );
});

async function saveRecipe(targetType: string, targetId: string, items: object[]) {
  const response = await test.http
    .put('/inventory/recipes')
    .set(owner.headers(branchId))
    .send({ targetType, targetId, items });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
}

function total(lines: OrderLine[]): number {
  return lines.reduce(
    (sum, line) =>
      sum +
      (line.unitPrice +
        line.modifiers.reduce((add, item) => add + item.priceDelta * item.quantity, 0)) *
        line.quantity,
    0,
  );
}

async function newOrder(lines: OrderLine[]): Promise<Order> {
  counter += 1;
  const response = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id: uuidv7(),
      invoiceNumber: invoiceNumber(device.code, counter),
      orderType: 'takeaway',
      lines,
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: total(lines),
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return orderBody.parse(response.body).data;
}

async function pay(order: Order, amount = order.total): Promise<void> {
  const response = await test.http
    .post(`/orders/${order.id}/payments`)
    .set(cashier.headers(branchId))
    .send({ id: uuidv7(), method: 'cash', amount });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
}

/** Waits for the deduction job of an order to finish. */
async function deducted(orderId: string) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const [row] = await test.db
      .select()
      .from(saleDeductions)
      .where(eq(saleDeductions.orderId, orderId));
    if (row) {
      return row;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`order ${orderId} was never deducted`);
}

async function stock(ingredientId: string): Promise<number> {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(eq(stockLevels.ingredientId, ingredientId));
  return row?.quantity ?? 0;
}

describe('deducting stock when an order is paid (INV-30)', () => {
  it('deducts by recipe, variant and options once the order is paid in full', async () => {
    const order = await newOrder([hotdogLine(menu, 2), coffeeLine(menu)]);
    await pay(order, 50_000);
    // Partly paid: nothing yet.
    expect(await deductions.pendingCount(branchId)).toBe(0);
    await pay(order, order.total - 50_000);
    const row = await deducted(order.id);
    expect(await stock(breadId)).toBe(98);
    // 2 × 1.025 sausages.
    expect(await stock(sausageId)).toBe(97.95);
    // Large coffee 40 ml + extra shot 10 ml.
    expect(await stock(milkId)).toBe(950);
    // INV-34: 2 × 2,800 + 2.05 × 6,200 + 50 × 100.
    expect(row.totalCost).toBe(5600 + 12_710 + 5000);
    const cost = apiSuccessSchema(saleCostSchema).parse(
      (
        await test.http
          .get(`/inventory/sale-costs/${order.id}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(cost.isDeducted).toBe(true);
    expect(cost.lines.map((line) => line.cost).sort((a, b) => a - b)).toEqual([5000, 18_310]);
    const movements = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.sourceId, order.id));
    expect(movements.every((movement) => movement.kind === 'sale')).toBe(true);
    expect(movements[0]?.sourceCode).toBe(order.invoiceNumber);
  });

  it('never deducts twice, whatever runs again or at once', async () => {
    const order = await newOrder([hotdogLine(menu)]);
    await pay(order);
    await deducted(order.id);
    expect(await deductions.deduct(order.id)).toBe('already');
    await deductions.enqueue(order.id);
    await deductions.sweep();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await stock(breadId)).toBe(99);
    const consumptions = await test.db
      .select()
      .from(saleConsumptions)
      .where(eq(saleConsumptions.orderId, order.id));
    expect(consumptions).toHaveLength(2);

    // A fresh order raced by the queued job and three direct runs: deducted once.
    const second = await newOrder([hotdogLine(menu)]);
    await pay(second);
    const outcomes = await Promise.all([
      deductions.deduct(second.id),
      deductions.deduct(second.id),
      deductions.deduct(second.id),
    ]);
    expect(outcomes.filter((outcome) => outcome === 'deducted').length).toBeLessThanOrEqual(1);
    await deducted(second.id);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await stock(breadId)).toBe(98);
  });

  it('uses the recipe in force when the order was made, not when it was paid', async () => {
    const order = await newOrder([hotdogLine(menu)]);
    await saveRecipe('product', menu.hotdog.id, [{ ingredientId: breadId, quantity: 3 }]);
    await pay(order);
    await deducted(order.id);
    expect(await stock(breadId)).toBe(99);
    expect(await stock(sausageId)).toBe(98.975);
  });

  it('deducts offline payments when they sync, lets stock go negative, and flags missing recipes', async () => {
    const orderId = uuidv7();
    let seq = 0;
    const command = (type: string, payload: Record<string, unknown>): SyncCommand => {
      seq += 1;
      return {
        id: uuidv7(),
        seq,
        type,
        aggregateId: orderId,
        occurredAt: new Date().toISOString(),
        catalogVersion: 0,
        calcVersion: CALC_VERSION,
        payload: { actorUserId: cashier.userId, ...payload },
      };
    };
    const lines = [hotdogLine(menu, 150), coffeeLine(menu)];
    // The medium coffee has no recipe at all.
    const medium: OrderLine = {
      ...coffeeLine(menu),
      id: uuidv7(),
      variantId: menu.coffee.variants.m,
      variantName: { vi: 'M' },
      unitPrice: 30_000,
      modifiers: [
        {
          modifierId: menu.coffee.lessSugar,
          groupId: menu.coffee.sugarGroup,
          name: { vi: 'Ít đường' },
          priceDelta: 0,
          quantity: 1,
        },
      ],
    };
    const all = [...lines, medium];
    const pushed = await test.http
      .post('/sync/push')
      .set(cashier.headers(branchId))
      .send({
        commands: [
          command('order.create', {
            id: orderId,
            invoiceNumber: invoiceNumber(device.code, 1),
            orderType: 'takeaway',
            lines: all,
            clientTotal: total(all),
          }),
          command('payment.create', { id: uuidv7(), method: 'cash', amount: total(all) }),
        ],
      })
      .expect(200);
    expect(
      apiSuccessSchema(syncPushResultSchema)
        .parse(pushed.body)
        .data.results.map((result) => result.outcome),
    ).toEqual(['accepted', 'accepted']);
    const row = await deducted(orderId);
    expect(row.missingRecipeItemIds).toEqual([medium.id]);
    expect(await stock(breadId)).toBe(-50);
    const [negative] = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.ingredientId, breadId))
      .orderBy(stockMovements.createdAt)
      .offset(1);
    expect(negative?.isNegative).toBe(true);
  });
});
