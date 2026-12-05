import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, orderSchema, refundStockStateSchema } from '@fnb/contract';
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
import { auditLogs } from '../audit/schema.js';
import { orderReasons } from '../orders/schema.js';
import {
  ingredients,
  refundStockReturns,
  saleDeductions,
  stockLevels,
  stockMovements,
} from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Order } from '@fnb/contract';

/** M6-09: a manager gives a refund back to stock on Admin, once (INV-31, 32, D-59). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let refunder: TestSession;
let breadId: string;
let sausageId: string;

const stateBody = apiSuccessSchema(refundStockStateSchema);
const statesBody = apiSuccessSchema(refundStockStateSchema.array());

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
        { ingredientId: sausageId, quantity: 1, wastePercent: 2 },
      ],
    })
    .expect(200);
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
        { ingredientId: breadId, kind: 'receipt', quantity: 10, unitCost: 2800 },
        { ingredientId: sausageId, kind: 'receipt', quantity: 10, unitCost: 6000 },
      ],
    }),
  );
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
  return order;
}

async function refund(order: Order, quantity: number, reasonId?: string): Promise<string> {
  const id = uuidv7();
  const response = await test.http
    .post(`/orders/${order.id}/refunds`)
    .set(refunder.headers(branchId))
    .send({
      id,
      items: [{ itemId: order.lines[0]?.id, quantity }],
      reason: 'Khách đổi ý',
      ...(reasonId ? { reasonId } : {}),
      returnToStock: false,
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return id;
}

async function reason(returnsToStock: boolean): Promise<string> {
  const [row] = await test.db
    .insert(orderReasons)
    .values({
      kind: 'refund',
      name: { vi: returnsToStock ? 'Khách huỷ sau khi trả tiền' : 'Món không đạt' },
      returnsToStock,
    })
    .returning({ id: orderReasons.id });
  return row?.id ?? '';
}

/** Waits for the queue to settle the refund: an automatic return row, or a quiet period. */
async function autoReturned(refundId: string, attempts = 60) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const rows = await test.db
      .select()
      .from(refundStockReturns)
      .where(eq(refundStockReturns.refundId, refundId));
    const row = rows.find((candidate) => candidate.isAutomatic);
    if (row) {
      return row;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return undefined;
}

async function stock(ingredientId: string) {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(eq(stockLevels.ingredientId, ingredientId));
  return { quantity: row?.quantity ?? 0, avgCost: row?.avgCost ?? 0 };
}

describe('returning a refund to stock (INV-31, D-59)', () => {
  it('puts back what the refunded lines used, at the sale cost, once', async () => {
    const order = await paidOrder(2);
    const refundId = await refund(order, 1);
    // The refund itself moves no stock: the cashier never chooses (D-59).
    const before = statesBody.parse(
      (
        await test.http
          .get(`/inventory/refund-returns?orderId=${order.id}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(before).toEqual([
      expect.objectContaining({ refundId, isReturned: false, hasUnservedItems: false }),
    ]);

    const returned = stateBody.parse(
      (
        await test.http
          .post('/inventory/refund-returns')
          .set(manager.headers(branchId))
          .send({ refundId, note: 'Chưa làm món' })
          .expect(200)
      ).body,
    ).data;
    expect(returned).toMatchObject({
      isReturned: true,
      returnedBy: manager.userId,
      // 1 × 2,800 + 1.02 × 6,000.
      value: 2800 + 6120,
      lines: [
        {
          quantity: 1,
          ingredients: expect.arrayContaining([{ ingredientId: breadId, quantity: 1 }]),
        },
      ],
    });
    // The job may or may not have run before: either way the order is deducted once.
    const [deduction] = await test.db
      .select()
      .from(saleDeductions)
      .where(eq(saleDeductions.orderId, order.id));
    expect(deduction).toBeDefined();
    expect(await stock(breadId)).toEqual({ quantity: 9, avgCost: 2800 });
    expect(await stock(sausageId)).toEqual({ quantity: 8.98, avgCost: 6000 });

    // A second click returns nothing more.
    await test.http
      .post('/inventory/refund-returns')
      .set(manager.headers(branchId))
      .send({ refundId })
      .expect(200);
    expect((await stock(breadId)).quantity).toBe(9);
    const movements = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.sourceId, refundId));
    expect(movements.map((row) => row.kind)).toEqual(['refund_return', 'refund_return']);
    expect(movements[0]?.sourceCode).toMatch(/^HT-Q1-/);
    const audits = await test.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'inventory.refund_return'));
    expect(audits).toHaveLength(1);
  });

  it('leaves the decision to managers with inventory.adjust', async () => {
    const order = await paidOrder(1);
    const refundId = await refund(order, 1);
    const denied = await test.http
      .post('/inventory/refund-returns')
      .set(cashier.headers(branchId))
      .send({ refundId });
    expect(denied.status).toBe(403);
    const states = statesBody.parse(
      (
        await test.http
          .get(`/inventory/refund-returns?orderId=${order.id}`)
          .set(cashier.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    // A line given back in full before the kitchen finished it: kept as waste unless returned.
    expect(states[0]).toMatchObject({ isReturned: false, hasUnservedItems: true, value: null });
    await test.http
      .post('/inventory/refund-returns')
      .set(manager.headers(branchId))
      .send({ refundId: uuidv7() })
      .expect(404);
  });
});

describe('returning to stock by the refund reason (D-68)', () => {
  it('gives back the unmade lines once when the reason says so, and the button only the rest', async () => {
    const flagged = await reason(true);
    const order = await paidOrder(1);
    const refundId = await refund(order, 1, flagged);
    const row = await autoReturned(refundId);
    expect(row).toMatchObject({ isAutomatic: true, returnedBy: null, value: 2800 + 6120 });
    expect(await stock(breadId)).toEqual({ quantity: 10, avgCost: 2800 });
    const audits = await test.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'inventory.refund_return_auto'));
    expect(audits).toHaveLength(1);
    const [state] = statesBody.parse(
      (
        await test.http
          .get(`/inventory/refund-returns?orderId=${order.id}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(state).toMatchObject({
      isAutoReturned: true,
      isReturned: false,
      canReturn: false,
      autoReturnedItemIds: [order.lines[0]?.id],
    });
    // Running the job again, or the manager pressing "Hoàn kho", returns nothing more.
    const { RefundStockReturnsService } = await import('./refund-returns.service.js');
    expect(await test.app.get(RefundStockReturnsService).autoReturn(refundId)).toBe('already');
    const pressed = await test.http
      .post('/inventory/refund-returns')
      .set(manager.headers(branchId))
      .send({ refundId });
    expect(pressed.body.error.code).toBe('REFUND_NOT_RETURNABLE');
    expect(await stock(breadId)).toEqual({ quantity: 10, avgCost: 2800 });
    const movements = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.sourceId, refundId));
    expect(movements).toHaveLength(2);
  });

  it('keeps served lines as waste and leaves them to the manager', async () => {
    const flagged = await reason(true);
    const order = await paidOrder(2);
    // One of two refunded: the line is not voided, so nothing was left unmade.
    const refundId = await refund(order, 1, flagged);
    expect(await autoReturned(refundId, 16)).toBeUndefined();
    expect(await stock(breadId)).toEqual({ quantity: 8, avgCost: 2800 });
    const returned = stateBody.parse(
      (
        await test.http
          .post('/inventory/refund-returns')
          .set(manager.headers(branchId))
          .send({ refundId })
          .expect(200)
      ).body,
    ).data;
    expect(returned).toMatchObject({ isReturned: true, isAutoReturned: false, canReturn: false });
    expect(await stock(breadId)).toEqual({ quantity: 9, avgCost: 2800 });
  });

  it('returns nothing when the reason does not give stock back', async () => {
    const plain = await reason(false);
    const order = await paidOrder(1);
    const refundId = await refund(order, 1, plain);
    expect(await autoReturned(refundId, 16)).toBeUndefined();
    const { RefundStockReturnsService } = await import('./refund-returns.service.js');
    expect(await test.app.get(RefundStockReturnsService).autoReturn(refundId)).toBe('skipped');
    expect(await stock(breadId)).toEqual({ quantity: 9, avgCost: 2800 });
  });
});
