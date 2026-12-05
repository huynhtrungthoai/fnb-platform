import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiPageSchema,
  apiSuccessSchema,
  stockCountListItemSchema,
  stockCountSchema,
} from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { ingredientGroups, ingredients, stockLevels, stockMovements } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { StockEntry } from './stock-ledger.service.js';

/** M6-10: stock counts closed into one adjustment of the differences (INV-40, 41). */

let test: TestApp;
let branchId: string;
let warehouseId: string;
let keeper: TestSession;
let manager: TestSession;
let breadId: string;
let beefId: string;
let sauceId: string;
let meatGroup: string;

const countBody = apiSuccessSchema(stockCountSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  warehouseId = (await test.app.get(WarehousesService).defaultFor(branchId)).id;
  keeper = await signInAs(test, 'stock_keeper', branchId);
  manager = await signInAs(test, 'manager', branchId);
  const [meat, bakery] = await test.db
    .insert(ingredientGroups)
    .values([{ name: { vi: 'Thịt' } }, { name: { vi: 'Bánh' } }])
    .returning({ id: ingredientGroups.id });
  meatGroup = meat?.id ?? '';
  const [bread, beef, sauce] = await test.db
    .insert(ingredients)
    .values([
      { code: 'NL-002', name: { vi: 'Bánh mì' }, baseUnit: { vi: 'cái' }, groupId: bakery?.id },
      { code: 'NL-004', name: { vi: 'Bò xay' }, baseUnit: { vi: 'g' }, groupId: meatGroup },
      { code: 'NL-011', name: { vi: 'Sốt' }, baseUnit: { vi: 'ml' } },
    ])
    .returning({ id: ingredients.id });
  breadId = bread?.id ?? '';
  beefId = beef?.id ?? '';
  sauceId = sauce?.id ?? '';
  await post([
    { ingredientId: breadId, kind: 'receipt', quantity: 264, unitCost: 2800 },
    { ingredientId: beefId, kind: 'receipt', quantity: 4620, unitCost: 245 },
  ]);
});

async function post(entries: StockEntry[]) {
  await test.db.transaction((tx) =>
    test.app.get(StockLedgerService).post(tx, {
      branchId,
      warehouseId,
      sourceType: 'goods_receipt',
      sourceId: uuidv7(),
      sourceCode: null,
      occurredAt: new Date(),
      businessDate: '2026-12-05',
      createdBy: null,
      entries,
    }),
  );
}

async function stock(ingredientId: string): Promise<number> {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(eq(stockLevels.ingredientId, ingredientId));
  return row?.quantity ?? 0;
}

describe('stock counts (INV-40, 41)', () => {
  it('books counted − book at count time, so a sale after the count still applies', async () => {
    const id = uuidv7();
    const created = countBody.parse(
      (
        await test.http
          .post('/inventory/stock-counts')
          .set(keeper.headers(branchId))
          .send({ id })
          .expect(201)
      ).body,
    ).data;
    expect(created).toMatchObject({ code: 'KK-Q1-0001', status: 'open', pendingDeductionCount: 0 });
    expect(created.items).toHaveLength(3);
    const counted = countBody.parse(
      (
        await test.http
          .post(`/inventory/stock-counts/${id}/counts`)
          .set(keeper.headers(branchId))
          .send({
            items: [
              { ingredientId: breadId, countedQuantity: 246 },
              { ingredientId: beefId, countedQuantity: 4620 },
            ],
          })
          .expect(200)
      ).body,
    ).data;
    // A stock keeper does not see costs.
    expect(counted.items.find((item) => item.ingredientId === breadId)).toMatchObject({
      bookQuantity: 264,
      countedQuantity: 246,
      difference: -18,
      value: null,
    });
    // Sold after the bread was counted: 4 more go out.
    await post([{ ingredientId: breadId, kind: 'sale', quantity: -4 }]);
    const preview = countBody.parse(
      (await test.http.get(`/inventory/stock-counts/${id}`).set(manager.headers(branchId))).body,
    ).data;
    expect(preview.items.find((item) => item.ingredientId === breadId)?.value).toBe(-50_400);

    const closed = countBody.parse(
      (
        await test.http
          .post(`/inventory/stock-counts/${id}/close`)
          .set(keeper.headers(branchId))
          .send({ note: 'Bánh mì ẩm mốc' })
          .expect(200)
      ).body,
    ).data;
    expect(closed).toMatchObject({ status: 'closed', adjustmentCode: 'DC-Q1-0001' });
    // 264 − 4 sold − 18 short = 242; the beef matched and the sauce was not counted.
    expect(await stock(breadId)).toBe(242);
    expect(await stock(beefId)).toBe(4620);
    const adjustment = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.sourceId, closed.adjustmentId ?? ''));
    expect(adjustment.map((row) => [row.kind, row.quantity, row.sourceCode])).toEqual([
      ['adjustment', -18, 'DC-Q1-0001'],
    ]);
    const again = await test.http
      .post(`/inventory/stock-counts/${id}/counts`)
      .set(keeper.headers(branchId))
      .send({ items: [{ ingredientId: breadId, countedQuantity: 1 }] });
    expect(again.body.error.code).toBe('STOCK_COUNT_CLOSED');
    const list = apiPageSchema(stockCountListItemSchema).parse(
      (await test.http.get('/inventory/stock-counts').set(keeper.headers(branchId)).expect(200))
        .body,
    );
    expect(list.data).toEqual([
      expect.objectContaining({
        code: 'KK-Q1-0001',
        itemCount: 3,
        countedCount: 2,
        adjustmentCode: 'DC-Q1-0001',
      }),
    ]);
  });

  it('counts some groups only, refuses closing with no count, and cancels', async () => {
    const id = uuidv7();
    const created = countBody.parse(
      (
        await test.http
          .post('/inventory/stock-counts')
          .set(keeper.headers(branchId))
          .send({ id, groupIds: [meatGroup] })
          .expect(201)
      ).body,
    ).data;
    expect(created.items.map((item) => item.ingredientId)).toEqual([beefId]);
    const empty = await test.http
      .post(`/inventory/stock-counts/${id}/close`)
      .set(keeper.headers(branchId))
      .send({});
    expect(empty.body.error.code).toBe('STOCK_COUNT_EMPTY');
    const foreign = await test.http
      .post(`/inventory/stock-counts/${id}/counts`)
      .set(keeper.headers(branchId))
      .send({ items: [{ ingredientId: sauceId, countedQuantity: 1 }] });
    expect(foreign.body.error.code).toBe('STOCK_COUNT_ITEM_INVALID');
    // Everything matching closes without an adjustment.
    await test.http
      .post(`/inventory/stock-counts/${id}/counts`)
      .set(keeper.headers(branchId))
      .send({ items: [{ ingredientId: beefId, countedQuantity: 4620 }] })
      .expect(200);
    const closed = countBody.parse(
      (
        await test.http
          .post(`/inventory/stock-counts/${id}/close`)
          .set(keeper.headers(branchId))
          .send({})
          .expect(200)
      ).body,
    ).data;
    expect(closed).toMatchObject({ status: 'closed', adjustmentId: null });

    const other = uuidv7();
    await test.http
      .post('/inventory/stock-counts')
      .set(keeper.headers(branchId))
      .send({ id: other });
    const cancelled = countBody.parse(
      (
        await test.http
          .post(`/inventory/stock-counts/${other}/cancel`)
          .set(keeper.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(cancelled.status).toBe('cancelled');
    const cook = await signInAs(test, 'kitchen', branchId);
    await test.http
      .post('/inventory/stock-counts')
      .set(cook.headers(branchId))
      .send({ id: uuidv7() })
      .expect(403);
  });
});
