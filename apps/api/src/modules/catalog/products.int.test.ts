import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { productSchema } from '@fnb/contract';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { auditLogs } from '../audit/schema.js';
import { categories, modifierGroups, productModifierGroups, productVariants } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Product } from '@fnb/contract';

let test: TestApp;
let owner: TestSession;
let branchId: string;
let hotdogs: string;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  owner = await signInAs(test, 'owner', null);
  hotdogs = await insertCategory('Hotdog');
});

async function insertCategory(name: string, parentId: string | null = null): Promise<string> {
  const [row] = await test.db
    .insert(categories)
    .values({ name: { vi: name }, parentId })
    .returning({ id: categories.id });
  return row?.id ?? '';
}

const dataOf = (body: unknown): unknown => (body as { data: unknown }).data;

function errorOf(body: unknown) {
  return (body as { error: { code: string; issues?: { path: string; rule: string }[] } }).error;
}

async function create(body: Record<string, unknown>): Promise<Product> {
  const response = await test.http
    .post('/products')
    .set(owner.headers())
    .send({ categoryId: hotdogs, ...body })
    .expect(201);
  return productSchema.parse(dataOf(response.body));
}

async function patch(id: string, body: Record<string, unknown>, status = 200) {
  return test.http.patch(`/products/${id}`).set(owner.headers()).send(body).expect(status);
}

async function search(query: Record<string, string>): Promise<Product[]> {
  const response = await test.http
    .get('/products')
    .query(query)
    .set(owner.headers(branchId))
    .expect(200);
  return productSchema.array().parse(dataOf(response.body));
}

describe('create (MENU-10, 11, 12, 14)', () => {
  it('creates a single-price product with its details', async () => {
    const product = await create({
      sku: 'hd-002',
      name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
      description: { vi: 'Phô mai cheddar' },
      price: 45_000,
      unit: { vi: 'cái', en: 'piece' },
      taxRatePercent: 8,
    });
    expect(product).toMatchObject({
      sku: 'HD-002',
      kind: 'standard',
      price: 45_000,
      taxRatePercent: 8,
      isActive: true,
      sortOrder: 0,
      variants: [],
    });
  });

  it('prices a product with variants by its variants, the first one default when none is', async () => {
    const product = await create({
      name: { vi: 'Trà đào' },
      price: 30_000,
      variants: [
        { name: { vi: 'Size M' }, sku: 'TD-M', price: 30_000 },
        { name: { vi: 'Size L' }, sku: 'TD-L', price: 38_000 },
      ],
    });
    expect(product.price).toBeNull();
    expect(product.variants.map((variant) => [variant.name.vi, variant.isDefault])).toEqual([
      ['Size M', true],
      ['Size L', false],
    ]);
  });

  it('applies the pricing rules', async () => {
    const send = (body: Record<string, unknown>) =>
      test.http
        .post('/products')
        .set(owner.headers())
        .send({ categoryId: hotdogs, name: { vi: 'Món' }, ...body })
        .expect(400);

    expect(errorOf((await send({})).body).issues).toEqual([{ path: 'price', rule: 'required' }]);
    expect(errorOf((await send({ kind: 'open_price', price: 1000 })).body).code).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      errorOf(
        (
          await send({
            variants: [
              { name: { vi: 'M' }, price: 1, isDefault: true },
              { name: { vi: 'L' }, price: 2, isDefault: true },
            ],
          })
        ).body,
      ).code,
    ).toBe('VALIDATION_FAILED');

    const openPrice = await create({ name: { vi: 'Hải sản theo cân' }, kind: 'open_price' });
    expect(openPrice).toMatchObject({ kind: 'open_price', price: null });
  });

  it('refuses a taken code and an unknown category', async () => {
    await create({ sku: 'HD-001', name: { vi: 'Hotdog' }, price: 35_000 });
    const taken = await test.http
      .post('/products')
      .set(owner.headers())
      .send({ categoryId: hotdogs, sku: 'hd-001', name: { vi: 'Khác' }, price: 1 })
      .expect(409);
    expect(errorOf(taken.body).code).toBe('SKU_TAKEN');

    const unknownCategory = await test.http
      .post('/products')
      .set(owner.headers())
      .send({ categoryId: owner.userId, name: { vi: 'Khác' }, price: 1 })
      .expect(400);
    expect(errorOf(unknownCategory.body).issues).toEqual([
      { path: 'categoryId', rule: 'not_found' },
    ]);
  });

  it('is for all-branches groups only (D-41)', async () => {
    const manager = await signInAs(test, 'manager', branchId);
    await test.http
      .post('/products')
      .set(manager.headers(branchId))
      .send({ categoryId: hotdogs, name: { vi: 'Món' }, price: 1 })
      .expect(403);
  });
});

describe('update', () => {
  it('edits, adds and removes variants as one list', async () => {
    const product = await create({
      name: { vi: 'Trà đào' },
      variants: [
        { name: { vi: 'Size M' }, price: 30_000 },
        { name: { vi: 'Size L' }, price: 38_000 },
      ],
    });
    const [m] = product.variants;

    const response = await patch(product.id, {
      variants: [
        { name: { vi: 'Size XL' }, price: 45_000, isDefault: true },
        { id: m?.id, name: { vi: 'Size M', en: 'Medium' }, price: 32_000 },
      ],
    });
    const after = productSchema.parse(dataOf(response.body));
    expect(
      after.variants.map((variant) => [variant.name.vi, variant.price, variant.isDefault]),
    ).toEqual([
      ['Size XL', 45_000, true],
      ['Size M', 32_000, false],
    ]);
    expect(after.variants[1]?.id).toBe(m?.id);

    const rows = await test.db
      .select({ deletedAt: productVariants.deletedAt })
      .from(productVariants)
      .where(eq(productVariants.productId, product.id));
    expect(rows.filter((row) => row.deletedAt !== null)).toHaveLength(1);
  });

  it('checks the pricing rules on the product as it will be', async () => {
    const product = await create({
      name: { vi: 'Trà đào' },
      variants: [{ name: { vi: 'Size M' }, price: 30_000 }],
    });

    const noPrice = await patch(product.id, { variants: [] }, 400);
    expect(errorOf(noPrice.body).issues).toEqual([{ path: 'price', rule: 'required' }]);

    const single = productSchema.parse(
      dataOf((await patch(product.id, { variants: [], price: 29_000 })).body),
    );
    expect(single).toMatchObject({ price: 29_000, variants: [] });
  });

  it('refuses a variant of another product', async () => {
    const other = await create({
      name: { vi: 'Khác' },
      variants: [{ name: { vi: 'M' }, price: 1 }],
    });
    const product = await create({ name: { vi: 'Món' }, price: 1 });

    const response = await patch(
      product.id,
      { variants: [{ id: other.variants[0]?.id, name: { vi: 'M' }, price: 1 }] },
      400,
    );
    expect(errorOf(response.body).issues).toEqual([{ path: 'variants.0.id', rule: 'not_found' }]);
  });
});

describe('list (MENU-18)', () => {
  it('finds by name without accents in either language, or by code', async () => {
    await create({ sku: 'HD-002', name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' }, price: 1 });
    await create({ sku: 'BG-001', name: { vi: 'Burger bò' }, price: 1 });

    const names = (rows: Product[]) => rows.map((row) => row.name.vi);
    expect(names(await search({ search: 'PHO MAI' }))).toEqual(['Hotdog phô mai']);
    expect(names(await search({ search: 'cheese' }))).toEqual(['Hotdog phô mai']);
    expect(names(await search({ search: 'bg-0' }))).toEqual(['Burger bò']);
    expect(names(await search({ search: '%' }))).toEqual([]);
  });

  it('filters by category with its sub-categories, and by status', async () => {
    const drinks = await insertCategory('Đồ uống');
    const tea = await insertCategory('Trà', drinks);
    await create({ categoryId: tea, name: { vi: 'Trà đào' }, price: 1 });
    const stopped = await create({ categoryId: drinks, name: { vi: 'Soda' }, price: 1 });
    await create({ name: { vi: 'Hotdog' }, price: 1 });
    await test.http.post(`/products/${stopped.id}/deactivate`).set(owner.headers()).expect(200);

    const names = (rows: Product[]) => rows.map((row) => row.name.vi).sort();
    expect(names(await search({ categoryId: drinks }))).toEqual(['Soda', 'Trà đào']);
    expect(names(await search({ categoryId: drinks, status: 'active' }))).toEqual(['Trà đào']);
    expect(names(await search({ status: 'inactive' }))).toEqual(['Soda']);
  });

  it('pages the results', async () => {
    for (const name of ['A', 'B', 'C']) {
      await create({ name: { vi: name }, price: 1 });
    }
    const response = await test.http
      .get('/products')
      .query({ pageSize: 2, page: 2 })
      .set(owner.headers(branchId))
      .expect(200);
    expect((response.body as { meta: { total: number } }).meta.total).toBe(3);
    expect(
      productSchema
        .array()
        .parse(dataOf(response.body))
        .map((row) => row.name.vi),
    ).toEqual(['C']);
  });
});

describe('duplicate, stop selling, delete', () => {
  it('copies a product with variants and modifier groups, without codes, stopped (MENU-16)', async () => {
    const product = await create({
      sku: 'TD',
      name: { vi: 'Trà đào' },
      variants: [{ name: { vi: 'M' }, sku: 'TD-M', price: 30_000 }],
    });
    const [group] = await test.db
      .insert(modifierGroups)
      .values({ name: { vi: 'Đá' } })
      .returning({ id: modifierGroups.id });
    await test.db
      .insert(productModifierGroups)
      .values({ productId: product.id, groupId: group?.id ?? '' });

    const response = await test.http
      .post(`/products/${product.id}/duplicate`)
      .set(owner.headers())
      .expect(201);
    const copy = productSchema.parse(dataOf(response.body));
    expect(copy).toMatchObject({ name: { vi: 'Trà đào' }, sku: null, isActive: false });
    expect(copy.variants.map((variant) => [variant.sku, variant.price, variant.isDefault])).toEqual(
      [[null, 30_000, true]],
    );
    const links = await test.db
      .select()
      .from(productModifierGroups)
      .where(eq(productModifierGroups.productId, copy.id));
    expect(links.map((link) => link.groupId)).toEqual([group?.id]);

    const [audit] = await test.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'product.duplicate'));
    expect(audit?.metadata).toMatchObject({ sourceProductId: product.id });
  });

  it('stops and resumes selling (MENU-15)', async () => {
    const product = await create({ name: { vi: 'Hotdog' }, price: 1 });
    const stopped = await test.http
      .post(`/products/${product.id}/deactivate`)
      .set(owner.headers())
      .expect(200);
    expect(productSchema.parse(dataOf(stopped.body)).isActive).toBe(false);
    const resumed = await test.http
      .post(`/products/${product.id}/activate`)
      .set(owner.headers())
      .expect(200);
    expect(productSchema.parse(dataOf(resumed.body)).isActive).toBe(true);
  });

  it('soft-deletes a product, freeing its code', async () => {
    const product = await create({ sku: 'HD-001', name: { vi: 'Hotdog' }, price: 1 });

    await test.http.delete(`/products/${product.id}`).set(owner.headers()).expect(204);

    await test.http.get(`/products/${product.id}`).set(owner.headers(branchId)).expect(404);
    expect(await search({})).toEqual([]);
    await create({ sku: 'HD-001', name: { vi: 'Hotdog mới' }, price: 1 });
  });
});

describe('list at one branch (MENU-18)', () => {
  it('carries branch prices and marks, and filters by availability there', async () => {
    const sold = await create({ name: { vi: 'Hotdog' }, price: 35_000 });
    const out = await create({ name: { vi: 'Burger' }, price: 59_000 });
    const off = await create({ name: { vi: 'Combo' }, price: 99_000 });
    const tea = await create({
      name: { vi: 'Trà đào' },
      variants: [{ name: { vi: 'M' }, price: 30_000 }],
    });
    const teaM = tea.variants[0]?.id ?? '';
    await test.http
      .patch(`/branches/${branchId}/menu`)
      .set(owner.headers(branchId))
      .send({
        products: [
          { productId: sold.id, price: 39_000 },
          { productId: off.id, isEnabled: false },
        ],
        variants: [{ variantId: teaM, price: 32_000 }],
      })
      .expect(200);
    await test.http
      .post(`/branches/${branchId}/menu/sold-out`)
      .set(owner.headers(branchId))
      .send({ productIds: [out.id] })
      .expect(200);

    const all = await search({ branchId });
    const byName = new Map(all.map((row) => [row.name.vi, row.atBranch]));
    expect(byName.get('Hotdog')).toEqual({
      isEnabled: true,
      price: 39_000,
      variantPrices: {},
      soldOut: null,
    });
    expect(byName.get('Trà đào')?.variantPrices).toEqual({ [teaM]: 32_000 });
    expect(byName.get('Burger')?.soldOut).not.toBeNull();
    expect(byName.get('Combo')?.isEnabled).toBe(false);

    const names = (rows: Product[]) => rows.map((row) => row.name.vi).sort();
    expect(names(await search({ branchId, availability: 'available' }))).toEqual([
      'Hotdog',
      'Trà đào',
    ]);
    expect(names(await search({ branchId, availability: 'sold_out' }))).toEqual(['Burger']);
    expect(names(await search({ branchId, availability: 'disabled' }))).toEqual(['Combo']);
    expect((await search({})).every((row) => row.atBranch === null)).toBe(true);
  });

  it('needs a branch for availability and the menu of that branch', async () => {
    await test.http
      .get('/products')
      .query({ availability: 'sold_out' })
      .set(owner.headers(branchId))
      .expect(400);
    const other = await createBranch(test, 'Q3');
    const manager = await signInAs(test, 'manager', branchId);
    await test.http
      .get('/products')
      .query({ branchId: other })
      .set(manager.headers(branchId))
      .expect(403);
  });
});
