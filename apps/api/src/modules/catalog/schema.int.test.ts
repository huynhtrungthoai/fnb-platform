import { eq, ilike, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createBranch } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import {
  branchPrices,
  categories,
  modifierGroups,
  modifiers,
  products,
  productVariants,
} from './schema.js';

import type { TestApp } from '../../test/test-app.js';

let test: TestApp;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
});

async function insertCategory(name: { vi: string; en?: string }): Promise<string> {
  const [row] = await test.db.insert(categories).values({ name }).returning({ id: categories.id });
  return row?.id ?? '';
}

async function insertProduct(values: { sku?: string; name?: { vi: string; en?: string } } = {}) {
  const categoryId = await insertCategory({ vi: 'Hotdog' });
  const [row] = await test.db
    .insert(products)
    .values({
      categoryId,
      name: values.name ?? { vi: 'Hotdog phô mai' },
      price: 35_000,
      sku: values.sku,
    })
    .returning({ id: products.id });
  return row?.id ?? '';
}

/** Postgres error code of a failed statement (23505 unique, 23514 check). */
async function failureCode(statement: Promise<unknown>): Promise<string | undefined> {
  try {
    await statement;
    return undefined;
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return cause?.code ?? (error as { code?: string }).code;
  }
}

describe('name_search', () => {
  it('holds both languages, lower-case and without accents', async () => {
    const id = await insertCategory({ vi: 'Đồ uống Đá Xay', en: 'Blended Drinks' });
    const [row] = await test.db
      .select({ nameSearch: categories.nameSearch })
      .from(categories)
      .where(eq(categories.id, id));
    expect(row?.nameSearch).toBe('do uong da xay blended drinks');
  });

  it('follows a renamed product and finds it without accents in either language', async () => {
    const id = await insertProduct({ name: { vi: 'Bánh mì kẹp' } });
    await test.db
      .update(products)
      .set({ name: { vi: 'Hotdog phô mai đặc biệt', en: 'Special cheese hotdog' } })
      .where(eq(products.id, id));

    const byVi = await test.db
      .select({ id: products.id })
      .from(products)
      .where(ilike(products.nameSearch, '%pho mai dac%'));
    const byEn = await test.db
      .select({ id: products.id })
      .from(products)
      .where(ilike(products.nameSearch, '%cheese hot%'));
    expect(byVi.map((row) => row.id)).toEqual([id]);
    expect(byEn.map((row) => row.id)).toEqual([id]);
  });

  it('has a trigram index', async () => {
    const result = await test.db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'products_name_search_idx'`,
    );
    expect(result.rows[0]?.indexdef).toContain('gin_trgm_ops');
  });
});

describe('constraints', () => {
  it('keeps 0 <= min_select <= max_select and max_select >= 1', async () => {
    const insert = (minSelect: number, maxSelect: number) =>
      test.db.insert(modifierGroups).values({ name: { vi: 'Chọn sốt' }, minSelect, maxSelect });
    expect(await failureCode(insert(2, 1))).toBe('23514');
    expect(await failureCode(insert(-1, 1))).toBe('23514');
    expect(await failureCode(insert(0, 0))).toBe('23514');
    expect(await failureCode(insert(1, 1))).toBeUndefined();
  });

  it('allows max_quantity above 1 but never below', async () => {
    const [group] = await test.db
      .insert(modifierGroups)
      .values({ name: { vi: 'Thêm topping' }, maxSelect: 3 })
      .returning({ id: modifierGroups.id });
    const insert = (maxQuantity: number) =>
      test.db.insert(modifiers).values({
        groupId: group?.id ?? '',
        name: { vi: 'Thêm phô mai' },
        priceDelta: 10_000,
        maxQuantity,
      });
    expect(await failureCode(insert(0))).toBe('23514');
    expect(await failureCode(insert(2))).toBeUndefined();
  });

  it('keeps SKUs unique among live products only', async () => {
    const first = await insertProduct({ sku: 'HD01' });
    expect(await failureCode(insertProduct({ sku: 'HD01' }))).toBe('23505');

    await test.db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, first));
    expect(await failureCode(insertProduct({ sku: 'HD01' }))).toBeUndefined();
  });

  it('allows one default variant per product', async () => {
    const productId = await insertProduct();
    const insert = (name: string) =>
      test.db
        .insert(productVariants)
        .values({ productId, name: { vi: name }, price: 30_000, isDefault: true });
    expect(await failureCode(insert('Size M'))).toBeUndefined();
    expect(await failureCode(insert('Size L'))).toBe('23505');
  });

  it('prices exactly one target per row, once per branch', async () => {
    const branchId = await createBranch(test, 'Q1');
    const productId = await insertProduct();
    const [variant] = await test.db
      .insert(productVariants)
      .values({ productId, name: { vi: 'Size L' }, price: 40_000 })
      .returning({ id: productVariants.id });

    expect(
      await failureCode(
        test.db
          .insert(branchPrices)
          .values({ branchId, productId, variantId: variant?.id, price: 1000 }),
      ),
    ).toBe('23514');
    expect(await failureCode(test.db.insert(branchPrices).values({ branchId, price: 1000 }))).toBe(
      '23514',
    );
    expect(
      await failureCode(
        test.db.insert(branchPrices).values({ branchId, productId, price: 39_000 }),
      ),
    ).toBeUndefined();
    expect(
      await failureCode(
        test.db.insert(branchPrices).values({ branchId, productId, price: 38_000 }),
      ),
    ).toBe('23505');
  });
});
