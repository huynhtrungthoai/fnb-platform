import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  branchMinStockSchema,
  stockCardSchema,
  stockRowSchema,
  stockValueSchema,
} from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import {
  assignRole,
  createBranch,
  createCustomRole,
  openSession,
  signInAs,
} from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { ingredients, stockLevels, stockMovements } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { StockEntry } from './stock-ledger.service.js';

/** M6-04: the stock ledger, its levels and moving-average cost, and the stock screens' reads. */

let test: TestApp;
let ledger: StockLedgerService;
let branchId: string;
let warehouseId: string;
let breadId: string;
let beefId: string;
let manager: TestSession;

const rowsBody = apiSuccessSchema(stockRowSchema.array());
const cardBody = apiSuccessSchema(stockCardSchema);

beforeAll(async () => {
  test = await createTestApp();
  ledger = test.app.get(StockLedgerService);
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  warehouseId = (await test.app.get(WarehousesService).defaultFor(branchId)).id;
  const [bread, beef] = await test.db
    .insert(ingredients)
    .values([
      { code: 'NL-002', name: { vi: 'Bánh mì' }, baseUnit: { vi: 'cái' }, minStock: 50 },
      { code: 'NL-004', name: { vi: 'Bò xay' }, baseUnit: { vi: 'g' }, minStock: 2000 },
    ])
    .returning({ id: ingredients.id });
  breadId = bread?.id ?? '';
  beefId = beef?.id ?? '';
  manager = await signInAs(test, 'manager', branchId);
});

async function post(entries: StockEntry[], occurredAt = new Date('2026-12-03T03:00:00Z')) {
  const businessDate = await ledger.businessDate(branchId, occurredAt);
  return test.db.transaction((tx) =>
    ledger.post(tx, {
      branchId,
      warehouseId,
      sourceType: 'goods_receipt',
      sourceId: uuidv7(),
      sourceCode: 'PN-Q1-0001',
      occurredAt,
      businessDate,
      createdBy: null,
      entries,
    }),
  );
}

async function level(ingredientId: string) {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(
      and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.ingredientId, ingredientId)),
    );
  return { quantity: row?.quantity ?? 0, avgCost: row?.avgCost ?? 0 };
}

describe('stock ledger (16, M6-04)', () => {
  it('writes the movement, the stock and the moving-average cost together', async () => {
    await post([{ ingredientId: breadId, kind: 'receipt', quantity: 100, unitCost: 2800 }]);
    await post([{ ingredientId: breadId, kind: 'receipt', quantity: 50, unitCost: 3100 }]);
    const [sale] = await post([{ ingredientId: breadId, kind: 'sale', quantity: -20 }]);
    expect(sale).toMatchObject({ unitCost: 2900, value: -58_000, balanceAfter: 130 });
    expect(await level(breadId)).toEqual({ quantity: 130, avgCost: 2900 });
    const movements = await test.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.ingredientId, breadId));
    expect(movements.map((row) => row.businessDate)).toEqual([
      '2026-12-03',
      '2026-12-03',
      '2026-12-03',
    ]);
  });

  it('rolls everything back when the document fails', async () => {
    await expect(
      test.db.transaction(async (tx) => {
        await ledger.post(tx, {
          branchId,
          warehouseId,
          sourceType: 'goods_receipt',
          sourceId: uuidv7(),
          sourceCode: null,
          occurredAt: new Date(),
          businessDate: '2026-12-04',
          createdBy: null,
          entries: [{ ingredientId: breadId, kind: 'receipt', quantity: 10, unitCost: 1000 }],
        });
        throw new Error('the document failed');
      }),
    ).rejects.toThrow('the document failed');
    expect(await level(breadId)).toEqual({ quantity: 0, avgCost: 0 });
    expect(await test.db.select().from(stockMovements)).toEqual([]);
  });

  it('allows negative stock, marks it, and takes the next receipt cost as the average', async () => {
    await post([{ ingredientId: beefId, kind: 'receipt', quantity: 1000, unitCost: 245 }]);
    const [sale] = await post([{ ingredientId: beefId, kind: 'sale', quantity: -1380 }]);
    expect(sale).toMatchObject({ isNegative: true, balanceAfter: -380, unitCost: 245 });
    await post([{ ingredientId: beefId, kind: 'receipt', quantity: 5000, unitCost: 250 }]);
    expect(await level(beefId)).toEqual({ quantity: 4620, avgCost: 250 });
  });

  it('reverses a document once, at its own cost, and works the average out again', async () => {
    await post([{ ingredientId: breadId, kind: 'receipt', quantity: 100, unitCost: 2800 }]);
    const [receipt] = await post([
      { ingredientId: breadId, kind: 'receipt', quantity: 50, unitCost: 3100 },
    ]);
    const source = {
      branchId,
      warehouseId,
      sourceType: 'goods_receipt' as const,
      sourceId: receipt?.sourceId ?? '',
      sourceCode: 'PN-Q1-0001',
      occurredAt: new Date(),
      businessDate: '2026-12-04',
      createdBy: null,
      note: 'nhập trùng',
    };
    const reversed = await test.db.transaction((tx) => ledger.reverse(tx, source));
    expect(reversed).toMatchObject([
      { kind: 'reversal', quantity: -50, unitCost: 3100, reversesMovementId: receipt?.id },
    ]);
    expect(await level(breadId)).toEqual({ quantity: 100, avgCost: 2800 });
    // A second reversal finds nothing left to reverse.
    expect(await test.db.transaction((tx) => ledger.reverse(tx, source))).toEqual([]);
  });

  it('keeps the stock right when documents of the same ingredients run at once', async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        post(
          index % 2 === 0
            ? [
                { ingredientId: breadId, kind: 'receipt', quantity: 10, unitCost: 1000 },
                { ingredientId: beefId, kind: 'receipt', quantity: 10, unitCost: 1000 },
              ]
            : [
                { ingredientId: beefId, kind: 'sale', quantity: -1 },
                { ingredientId: breadId, kind: 'sale', quantity: -1 },
              ],
        ),
      ),
    );
    expect(await level(breadId)).toEqual({ quantity: 45, avgCost: 1000 });
    expect(await level(beefId)).toEqual({ quantity: 45, avgCost: 1000 });
  });
});

describe('stock screens (INV-42 → 44)', () => {
  beforeEach(async () => {
    await post(
      [{ ingredientId: breadId, kind: 'receipt', quantity: 120, unitCost: 2750 }],
      new Date('2026-11-23T03:00:00Z'),
    );
    await post(
      [{ ingredientId: breadId, kind: 'receipt', quantity: 120, unitCost: 2850 }],
      new Date('2026-11-24T03:00:00Z'),
    );
    await post(
      [{ ingredientId: breadId, kind: 'sale', quantity: -3 }],
      new Date('2026-11-24T05:00:00Z'),
    );
    await post(
      [{ ingredientId: breadId, kind: 'sale', quantity: -2 }],
      new Date('2026-11-24T06:00:00Z'),
    );
    await post(
      [{ ingredientId: breadId, kind: 'issue', quantity: -18 }],
      new Date('2026-11-25T14:00:00Z'),
    );
  });

  it('shows the stock with its warning state, and costs only with inventory.view_cost', async () => {
    const rows = rowsBody.parse(
      (await test.http.get('/inventory/stock').set(manager.headers(branchId)).expect(200)).body,
    ).data;
    expect(rows.map((row) => [row.code, row.levels])).toEqual([
      [
        'NL-002',
        [expect.objectContaining({ branchId, quantity: 217, status: 'ok', avgCost: 2800 })],
      ],
      ['NL-004', [expect.objectContaining({ quantity: 0, status: 'out', value: 0 })]],
    ]);
    const keeper = await signInAs(test, 'stock_keeper', branchId);
    const seen = rowsBody.parse(
      (
        await test.http
          .get('/inventory/stock?alertsOnly=true')
          .set(keeper.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(seen.map((row) => [row.code, row.levels[0]?.avgCost, row.levels[0]?.value])).toEqual([
      ['NL-004', null, null],
    ]);
    await test.http.get('/inventory/stock/value').set(keeper.headers(branchId)).expect(403);
    const value = apiSuccessSchema(stockValueSchema).parse(
      (await test.http.get('/inventory/stock/value').set(manager.headers(branchId)).expect(200))
        .body,
    ).data;
    expect(value).toMatchObject({ totalValue: 217 * 2800, lowCount: 1, negativeCount: 0 });
  });

  it('lists only the branches the caller sees', async () => {
    const other = await createBranch(test, 'Q3');
    const rows = rowsBody.parse(
      (await test.http.get('/inventory/stock').set(manager.headers(branchId))).body,
    ).data;
    expect(rows[0]?.levels.map((item) => item.branchId)).toEqual([branchId]);
    await test.http
      .get(`/inventory/stock?branchId=${other}`)
      .set(manager.headers(branchId))
      .expect(403);
  });

  it('keeps a minimum per branch over the ingredient default (M6-15)', async () => {
    const other = await createBranch(test, 'Q3');
    const owner = await signInAs(test, 'owner', null);
    const set = (session: TestSession, minStock: number | null, branch = branchId) =>
      test.http
        .put('/inventory/stock/min-stock')
        .set(session.headers(branch))
        .send({ ingredientId: breadId, minStock });
    const saved = apiSuccessSchema(branchMinStockSchema).parse(
      (await set(manager, 300).expect(200)).body,
    ).data;
    expect(saved).toEqual({
      ingredientId: breadId,
      branchId,
      minStock: 300,
      isBranchMinStock: true,
    });
    const levels = async () =>
      rowsBody
        .parse((await test.http.get('/inventory/stock').set(owner.headers(branchId))).body)
        .data.find((row) => row.ingredientId === breadId)?.levels;
    expect(await levels()).toEqual([
      expect.objectContaining({ branchId, minStock: 300, isBranchMinStock: true, status: 'low' }),
      expect.objectContaining({ branchId: other, minStock: 50, isBranchMinStock: false }),
    ]);
    const value = apiSuccessSchema(stockValueSchema).parse(
      (await test.http.get('/inventory/stock/value').set(manager.headers(branchId))).body,
    ).data;
    expect(value.lowCount).toBe(2);
    const audit = await test.http.get('/audit-logs').set(owner.headers(branchId)).expect(200);
    expect(JSON.stringify(audit.body)).toContain('ingredient.branch_min_stock');
    await set(manager, null).expect(200);
    expect((await levels())?.[0]).toMatchObject({ minStock: 50, isBranchMinStock: false });
    const kitchen = await signInAs(test, 'kitchen', branchId);
    await set(kitchen, 10).expect(403);
    // D-69: whoever manages the shared ingredients may set it too, without inventory.receive.
    const itemsManager = uuidv7();
    await assignRole(test, {
      userId: itemsManager,
      branchId: null,
      roleId: await createCustomRole(test, 'Items', ['inventory.view', 'inventory.manage_items']),
    });
    await set(await openSession(test, itemsManager), 120).expect(200);
    expect((await levels())?.[0]).toMatchObject({ minStock: 120, isBranchMinStock: true });
    await test.http
      .put('/inventory/stock/min-stock')
      .set(manager.headers(branchId))
      .send({ ingredientId: uuidv7(), minStock: 1 })
      .expect(404);
  });

  it('gives the stock card with its opening balance, running balance and grouped sales', async () => {
    const card = cardBody.parse(
      (
        await test.http
          .get(`/inventory/stock-card?ingredientId=${breadId}&from=2026-11-24&to=2026-11-26`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(card.openingQuantity).toBe(120);
    expect(card.lines.map((line) => [line.kind, line.quantity, line.balance])).toEqual([
      ['receipt', 120, 240],
      ['sale', -3, 237],
      ['sale', -2, 235],
      ['issue', -18, 217],
    ]);
    expect(card).toMatchObject({ totalIn: 120, totalOut: -23, closingQuantity: 217 });
    const grouped = cardBody.parse(
      (
        await test.http
          .get(
            `/inventory/stock-card?ingredientId=${breadId}&from=2026-11-24&to=2026-11-26&groupSales=true`,
          )
          .set(manager.headers(branchId))
      ).body,
    ).data;
    expect(grouped.lines.map((line) => [line.kind, line.quantity, line.groupedCount])).toEqual([
      ['receipt', 120, 1],
      ['sale', -5, 2],
      ['issue', -18, 1],
    ]);
  });
});
