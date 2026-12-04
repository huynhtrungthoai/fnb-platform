import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { uuidv7 } from '@fnb/utils';

import { createBranch } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { ingredients, stockLevels, stockMovements, warehouses } from './schema.js';

import type { TestApp } from '../../test/test-app.js';

/** Database rules of the inventory tables (M6-01). */

let test: TestApp;
let branchId: string;
let warehouseId: string;
let ingredientId: string;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  const [warehouse] = await test.db
    .insert(warehouses)
    .values({ branchId, name: { vi: 'Kho Q1', en: 'Q1 store' }, isDefault: true })
    .returning({ id: warehouses.id });
  warehouseId = warehouse?.id ?? '';
  const [ingredient] = await test.db
    .insert(ingredients)
    .values({ code: 'NL-001', name: { vi: 'Xúc xích' }, baseUnit: { vi: 'cái', en: 'pc' } })
    .returning({ id: ingredients.id });
  ingredientId = ingredient?.id ?? '';
});

/** Postgres error code of a failed statement (23505 unique, 23514 check, 23001 append-only). */
async function failureCode(statement: Promise<unknown>): Promise<string | undefined> {
  try {
    await statement;
    return undefined;
  } catch (error) {
    const candidates = [error, error instanceof Error ? error.cause : undefined];
    for (const candidate of candidates) {
      if (typeof candidate === 'object' && candidate !== null && 'code' in candidate) {
        return String(candidate.code);
      }
    }
    return undefined;
  }
}

function movement(overrides: Partial<typeof stockMovements.$inferInsert> = {}) {
  return {
    branchId,
    warehouseId,
    ingredientId,
    kind: 'receipt' as const,
    quantity: 12.5,
    unitCost: 1234.5678,
    value: 15432,
    balanceAfter: 12.5,
    avgCostAfter: 1234.5678,
    sourceType: 'goods_receipt' as const,
    sourceId: uuidv7(),
    businessDate: '2026-12-04',
    occurredAt: new Date(),
    ...overrides,
  };
}

describe('inventory schema', () => {
  it('keeps three decimals of quantity and four of cost', async () => {
    const [row] = await test.db.insert(stockMovements).values(movement()).returning();
    expect(row?.quantity).toBe(12.5);
    expect(row?.unitCost).toBe(1234.5678);
    await test.db
      .insert(stockLevels)
      .values({ warehouseId, ingredientId, branchId, quantity: 0.123 });
    const [level] = await test.db
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.ingredientId, ingredientId));
    expect(level?.quantity).toBe(0.123);
  });

  it('never changes nor deletes a stock movement', async () => {
    const [row] = await test.db.insert(stockMovements).values(movement()).returning();
    const id = row?.id ?? '';
    expect(
      await failureCode(
        test.db.update(stockMovements).set({ quantity: 1 }).where(eq(stockMovements.id, id)),
      ),
    ).toBe('23001');
    expect(await failureCode(test.db.delete(stockMovements).where(eq(stockMovements.id, id)))).toBe(
      '23001',
    );
  });

  it('reverses a movement at most once and refuses a zero movement', async () => {
    const [row] = await test.db.insert(stockMovements).values(movement()).returning();
    const reversal = movement({ kind: 'reversal', quantity: -12.5, reversesMovementId: row?.id });
    await test.db.insert(stockMovements).values(reversal);
    expect(await failureCode(test.db.insert(stockMovements).values(reversal))).toBe('23505');
    expect(
      await failureCode(test.db.insert(stockMovements).values(movement({ quantity: 0 }))),
    ).toBe('23514');
  });

  it('keeps one default warehouse per branch and unique ingredient codes', async () => {
    expect(
      await failureCode(
        test.db.insert(warehouses).values({ branchId, name: { vi: 'Kho 2' }, isDefault: true }),
      ),
    ).toBe('23505');
    await test.db.insert(warehouses).values({ branchId, name: { vi: 'Kho phụ' } });
    expect(
      await failureCode(
        test.db
          .insert(ingredients)
          .values({ code: 'NL-001', name: { vi: 'Trùng' }, baseUnit: { vi: 'g' } }),
      ),
    ).toBe('23505');
  });
});
