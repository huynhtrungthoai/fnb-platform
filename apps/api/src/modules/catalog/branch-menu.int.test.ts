import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { branchMenuSchema } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { BranchMenuService } from './branch-menu.service.js';
import { categories, modifierGroups, modifiers, products, productVariants } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { BranchMenu } from '@fnb/contract';

let test: TestApp;
let q1: string;
let q3: string;
let manager: TestSession;
let hotdog: string;
let tea: string;
let teaL: string;
let seafood: string;
let cheese: string;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  q1 = await createBranch(test, 'Q1');
  q3 = await createBranch(test, 'Q3');
  manager = await signInAs(test, 'manager', q1);
  const [category] = await test.db
    .insert(categories)
    .values({ name: { vi: 'Món' } })
    .returning({ id: categories.id });
  const categoryId = category?.id ?? '';
  const insert = async (values: Partial<typeof products.$inferInsert>) => {
    const [row] = await test.db
      .insert(products)
      .values({ categoryId, name: { vi: 'Món' }, ...values })
      .returning({ id: products.id });
    return row?.id ?? '';
  };
  hotdog = await insert({ name: { vi: 'Hotdog' }, price: 35_000 });
  tea = await insert({ name: { vi: 'Trà đào' } });
  seafood = await insert({ name: { vi: 'Hải sản' }, kind: 'open_price' });
  const [variant] = await test.db
    .insert(productVariants)
    .values({ productId: tea, name: { vi: 'L' }, price: 38_000, isDefault: true })
    .returning({ id: productVariants.id });
  teaL = variant?.id ?? '';
  const [group] = await test.db
    .insert(modifierGroups)
    .values({ name: { vi: 'Topping' }, maxSelect: 3 })
    .returning({ id: modifierGroups.id });
  const [option] = await test.db
    .insert(modifiers)
    .values({ groupId: group?.id ?? '', name: { vi: 'Phô mai' }, priceDelta: 10_000 })
    .returning({ id: modifiers.id });
  cheese = option?.id ?? '';
});

const dataOf = (body: unknown): BranchMenu =>
  branchMenuSchema.parse((body as { data: unknown }).data);

function errorOf(body: unknown) {
  return (body as { error: { code: string; issues?: { path: string; rule: string }[] } }).error;
}

const patch = (session: TestSession, branchId: string, body: object, status = 200) =>
  test.http
    .patch(`/branches/${branchId}/menu`)
    .set(session.headers(branchId))
    .send(body)
    .expect(status);

describe('prices and enabled flags (MENU-30, 31)', () => {
  it('lets a branch manager price and switch off items at their own branch only (D-41)', async () => {
    const response = await patch(manager, q1, {
      products: [
        { productId: hotdog, price: 39_000 },
        { productId: tea, isEnabled: false },
      ],
      variants: [{ variantId: teaL, price: 40_000 }],
      modifiers: [{ modifierId: cheese, price: 12_000 }],
    });
    const menu = dataOf(response.body);
    expect(menu.products).toEqual(
      expect.arrayContaining([
        { productId: hotdog, isEnabled: true, price: 39_000, soldOut: null },
        { productId: tea, isEnabled: false, price: null, soldOut: null },
      ]),
    );
    expect(menu.variants).toEqual([{ variantId: teaL, price: 40_000 }]);
    expect(menu.modifiers).toEqual([{ modifierId: cheese, price: 12_000, soldOut: null }]);

    await test.http
      .patch(`/branches/${q3}/menu`)
      .set(manager.headers(q1))
      .send({ products: [{ productId: hotdog, price: 1 }] })
      .expect(403);
  });

  it('returns to the shared price and settings', async () => {
    await patch(manager, q1, {
      products: [{ productId: hotdog, price: 39_000, isEnabled: false }],
    });
    const response = await patch(manager, q1, {
      products: [{ productId: hotdog, price: null, isEnabled: true }],
    });
    expect(dataOf(response.body).products).toEqual([]);
  });

  it('prices products with variants per variant and open-price products at sale', async () => {
    const response = await patch(
      manager,
      q1,
      {
        products: [
          { productId: tea, price: 1 },
          { productId: seafood, price: 1 },
          { productId: uuidv7(), isEnabled: false },
        ],
      },
      400,
    );
    expect(errorOf(response.body).issues).toEqual([
      { path: 'products.0.price', rule: 'has_variants' },
      { path: 'products.1.price', rule: 'open_price' },
      { path: 'products.2.productId', rule: 'not_found' },
    ]);
  });

  it('is not open to a cashier', async () => {
    const cashier = await signInAs(test, 'cashier', q1);
    await patch(cashier, q1, { products: [{ productId: hotdog, price: 1 }] }, 403);
  });
});

describe('sold out (MENU-24, 32)', () => {
  it('lets a cashier mark items sold out and back in stock', async () => {
    const cashier = await signInAs(test, 'cashier', q1);
    const marked = await test.http
      .post(`/branches/${q1}/menu/sold-out`)
      .set(cashier.headers(q1))
      .send({ productIds: [hotdog], modifierIds: [cheese], until: 'manual' })
      .expect(200);
    const menu = dataOf(marked.body);
    expect(menu.products[0]).toMatchObject({ productId: hotdog, soldOut: { until: null } });
    expect(menu.modifiers[0]).toMatchObject({ modifierId: cheese, soldOut: { until: null } });

    const reopened = await test.http
      .post(`/branches/${q1}/menu/back-in-stock`)
      .set(cashier.headers(q1))
      .send({ productIds: [hotdog], modifierIds: [cheese] })
      .expect(200);
    expect(dataOf(reopened.body)).toMatchObject({ products: [], modifiers: [] });
  });

  it('ends a default mark at the start of the next business day', async () => {
    const service = test.app.get(BranchMenuService);
    // 21:30 in Ho Chi Minh City (UTC+7); the default day cutoff is 00:00.
    const evening = new Date('2026-12-01T14:30:00.000Z');
    await service.markSoldOut(
      q1,
      { productIds: [hotdog], modifierIds: [], until: 'next_business_day' },
      evening,
    );

    const tonight = await service.get(q1, new Date('2026-12-01T16:59:00.000Z'));
    expect(tonight.products[0]?.soldOut).toEqual({
      since: evening.toISOString(),
      until: '2026-12-01T17:00:00.000Z',
    });
    const tomorrow = await service.get(q1, new Date('2026-12-01T17:00:00.000Z'));
    expect(tomorrow.products).toEqual([]);
  });

  it('needs at least one item and known items', async () => {
    const cashier = await signInAs(test, 'cashier', q1);
    await test.http
      .post(`/branches/${q1}/menu/sold-out`)
      .set(cashier.headers(q1))
      .send({})
      .expect(400);
    const unknown = await test.http
      .post(`/branches/${q1}/menu/sold-out`)
      .set(cashier.headers(q1))
      .send({ modifierIds: [uuidv7()] })
      .expect(400);
    expect(errorOf(unknown.body).issues).toEqual([{ path: 'modifierIds.0', rule: 'not_found' }]);
  });
});

describe('copy from another branch (MENU-33)', () => {
  it('replaces prices and switches, keeps sold-out marks', async () => {
    const owner = await signInAs(test, 'owner', null);
    await patch(owner, q3, {
      products: [
        { productId: hotdog, price: 41_000 },
        { productId: seafood, isEnabled: false },
      ],
      variants: [{ variantId: teaL, price: 42_000 }],
    });
    await patch(owner, q1, {
      products: [{ productId: tea, isEnabled: false }],
      modifiers: [{ modifierId: cheese, price: 9000 }],
    });
    await test.http
      .post(`/branches/${q1}/menu/sold-out`)
      .set(owner.headers(q1))
      .send({ productIds: [hotdog], until: 'manual' })
      .expect(200);

    const response = await test.http
      .post(`/branches/${q1}/menu/copy`)
      .set(owner.headers(q1))
      .send({ sourceBranchId: q3 })
      .expect(200);
    const menu = dataOf(response.body);
    expect(menu.variants).toEqual([{ variantId: teaL, price: 42_000 }]);
    expect(menu.modifiers).toEqual([]);
    const byId = new Map(menu.products.map((item) => [item.productId, item]));
    expect(byId.get(hotdog)).toMatchObject({
      price: 41_000,
      isEnabled: true,
      soldOut: { until: null },
    });
    expect(byId.get(seafood)).toMatchObject({ isEnabled: false });
    expect(byId.has(tea)).toBe(false);
  });

  it('copies only the part asked for', async () => {
    const owner = await signInAs(test, 'owner', null);
    await patch(owner, q3, { products: [{ productId: hotdog, price: 41_000, isEnabled: false }] });

    const response = await test.http
      .post(`/branches/${q1}/menu/copy`)
      .set(owner.headers(q1))
      .send({ sourceBranchId: q3, isEnabled: false })
      .expect(200);
    expect(dataOf(response.body).products).toEqual([
      { productId: hotdog, isEnabled: true, price: 41_000, soldOut: null },
    ]);
  });

  it('needs the menu of the source branch to be visible to the caller', async () => {
    const refused = await test.http
      .post(`/branches/${q1}/menu/copy`)
      .set(manager.headers(q1))
      .send({ sourceBranchId: q3 })
      .expect(403);
    expect(errorOf(refused.body).code).toBe('PERMISSION_DENIED');

    const same = await test.http
      .post(`/branches/${q1}/menu/copy`)
      .set(manager.headers(q1))
      .send({ sourceBranchId: q1 })
      .expect(400);
    expect(errorOf(same.body).issues).toEqual([{ path: 'sourceBranchId', rule: 'same_branch' }]);
  });
});
