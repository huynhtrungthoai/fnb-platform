import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  apiSuccessSchema,
  authTokensSchema,
  categorySchema,
  menuSnapshotSchema,
  menuVersionSchema,
  modifierGroupDetailSchema,
  productSchema,
} from '@fnb/contract';

import { BRANCH_HEADER } from './common/decorators/access.decorators.js';
import { products, productVariants } from './modules/catalog/schema.js';
import { createAccount, createBranch } from './test/auth-helpers.js';
import { createTestApp } from './test/test-app.js';

import type { TestApp } from './test/test-app.js';
import type { AuthTokens, MenuSnapshot } from '@fnb/contract';
import type { Response } from 'supertest';

/**
 * End-to-end flows of milestone M2 (M2-15), through the HTTP API only: the owner builds the
 * shared menu, branch staff price and mark it, and POS reads the result as a versioned snapshot.
 * Module tests cover each rule in detail; these check option rules, effective prices, soft
 * deletes and versions working together.
 */

let test: TestApp;
let q1: string;
let q3: string;

beforeAll(async () => {
  test = await createTestApp();
});

beforeEach(async () => {
  await test.reset();
  q1 = await createBranch(test, 'Q1');
  q3 = await createBranch(test, 'Q3');
  await createAccount(test, {
    username: 'owner',
    password: 'owner-pass-2026',
    role: { code: 'owner', branchId: null },
  });
  await createAccount(test, {
    username: 'manager',
    pin: '135790',
    role: { code: 'manager', branchId: q1 },
  });
  await createAccount(test, {
    username: 'cashier',
    pin: '246802',
    role: { code: 'cashier', branchId: q1 },
  });
});

afterAll(async () => {
  await test.close();
});

const tokensBody = apiSuccessSchema(authTokensSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

async function login(username: string, secret: string): Promise<AuthTokens> {
  const response = await test.http.post('/auth/login').send({ username, secret }).expect(200);
  return tokensBody.parse(response.body).data;
}

const as = (tokens: AuthTokens, branchId?: string) => ({
  authorization: `Bearer ${tokens.accessToken}`,
  ...(branchId ? { [BRANCH_HEADER]: branchId } : {}),
});

async function version(tokens: AuthTokens, branchId: string): Promise<number> {
  const response = await test.http
    .get(`/branches/${branchId}/menu/version`)
    .set(as(tokens, branchId))
    .expect(200);
  return apiSuccessSchema(menuVersionSchema).parse(response.body).data.version;
}

async function snapshot(tokens: AuthTokens, branchId: string): Promise<MenuSnapshot> {
  const response = await test.http
    .get(`/branches/${branchId}/menu/snapshot`)
    .set(as(tokens, branchId))
    .expect(200);
  return apiSuccessSchema(menuSnapshotSchema).parse(response.body).data;
}

/** The owner builds a small menu: a hotdog in two sizes with a required sauce and toppings. */
async function buildMenu(owner: AuthTokens) {
  const category = categorySchema.parse(
    (
      await test.http
        .post('/categories')
        .set(as(owner))
        .send({ name: { vi: 'Hotdog', en: 'Hotdogs' } })
        .expect(201)
    ).body.data,
  );
  const group = async (body: Record<string, unknown>) =>
    modifierGroupDetailSchema.parse(
      (await test.http.post('/modifier-groups').set(as(owner)).send(body).expect(201)).body.data,
    );
  const sauce = await group({
    name: { vi: 'Chọn sốt', en: 'Sauce' },
    minSelect: 1,
    maxSelect: 1,
    modifiers: [{ name: { vi: 'Sốt cay' }, isDefault: true }, { name: { vi: 'Mayo' } }],
  });
  const toppings = await group({
    name: { vi: 'Thêm topping' },
    maxSelect: 3,
    maxRepeat: 2,
    modifiers: [{ name: { vi: 'Thêm phô mai' }, priceDelta: 10_000 }],
  });
  const hotdog = productSchema.parse(
    (
      await test.http
        .post('/products')
        .set(as(owner))
        .send({
          categoryId: category.id,
          name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
          sku: 'hd-002',
          variants: [
            { name: { vi: 'Size M' }, price: 45_000 },
            { name: { vi: 'Size L' }, price: 55_000 },
          ],
        })
        .expect(201)
    ).body.data,
  );
  await test.http
    .put(`/products/${hotdog.id}/modifier-groups`)
    .set(as(owner))
    .send({ groupIds: [sauce.id, toppings.id] })
    .expect(200);
  return { category, sauce, toppings, hotdog };
}

describe('menu from the shared catalog to POS', () => {
  it('checks option rules on the group as it will be', async () => {
    const owner = await login('owner', 'owner-pass-2026');
    const { sauce, toppings } = await buildMenu(owner);
    // Required minimum above the number of options, and more defaults than the maximum.
    const tooFew = await test.http
      .patch(`/modifier-groups/${sauce.id}`)
      .set(as(owner))
      .send({ minSelect: 3, maxSelect: 3 })
      .expect(400);
    expect(errorOf(tooFew).issues).toContainEqual({ path: 'minSelect', rule: 'above_options' });
    const defaults = await test.http
      .patch(`/modifier-groups/${sauce.id}`)
      .set(as(owner))
      .send({
        modifiers: sauce.modifiers.map((option) => ({
          id: option.id,
          name: option.name,
          isDefault: true,
        })),
      })
      .expect(400);
    expect(errorOf(defaults).issues).toContainEqual({
      path: 'modifiers',
      rule: 'too_many_defaults',
    });
    await test.http
      .patch(`/modifier-groups/${toppings.id}`)
      .set(as(owner))
      .send({ maxRepeat: 11 })
      .expect(400);
    // The snapshot carries the rules POS enforces.
    const menu = await snapshot(owner, q1);
    expect(menu.modifierGroups.find((group) => group.id === sauce.id)).toMatchObject({
      minSelect: 1,
      maxSelect: 1,
    });
    expect(menu.modifierGroups.find((group) => group.id === toppings.id)).toMatchObject({
      maxSelect: 3,
      maxRepeat: 2,
    });
  });

  it('applies each branch its own effective prices and marks, and moves only its version', async () => {
    const owner = await login('owner', 'owner-pass-2026');
    const { hotdog, toppings } = await buildMenu(owner);
    const manager = await login('manager', '135790');
    const cashier = await login('cashier', '246802');
    const [sizeM, sizeL] = hotdog.variants;
    const cheese = toppings.modifiers[0];
    const before = { q1: await version(owner, q1), q3: await version(owner, q3) };

    // The manager prices size L and the cheese at Q1 only; a cashier may not.
    await test.http
      .patch(`/branches/${q1}/menu`)
      .set(as(manager, q1))
      .send({
        variants: [{ variantId: sizeL?.id, price: 59_000 }],
        modifiers: [{ modifierId: cheese?.id, price: 12_000 }],
      })
      .expect(200);
    expect(
      errorOf(
        await test.http.patch(`/branches/${q1}/menu`).set(as(cashier, q1)).send({ products: [] }),
      ).code,
    ).toBe('PERMISSION_DENIED');
    expect(
      errorOf(
        await test.http.patch(`/branches/${q3}/menu`).set(as(manager, q3)).send({ products: [] }),
      ).code,
    ).toBe('PERMISSION_DENIED');
    // The cashier marks the cheese sold out for the day.
    await test.http
      .post(`/branches/${q1}/menu/sold-out`)
      .set(as(cashier, q1))
      .send({ modifierIds: [cheese?.id] })
      .expect(200);

    expect(await version(owner, q1)).toBeGreaterThan(before.q1);
    expect(await version(owner, q3)).toBe(before.q3);

    const atQ1 = await snapshot(manager, q1);
    const atQ3 = await snapshot(owner, q3);
    expect(atQ1.version).toBe(await version(owner, q1));
    const variantsAt = (menu: MenuSnapshot) =>
      menu.products
        .find((product) => product.id === hotdog.id)
        ?.variants.map((variant) => [variant.id, variant.price]);
    expect(variantsAt(atQ1)).toEqual([
      [sizeM?.id, 45_000],
      [sizeL?.id, 59_000],
    ]);
    expect(variantsAt(atQ3)).toEqual([
      [sizeM?.id, 45_000],
      [sizeL?.id, 55_000],
    ]);
    const cheeseAt = (menu: MenuSnapshot) =>
      menu.modifierGroups
        .flatMap((group) => group.modifiers)
        .find((option) => option.id === cheese?.id);
    expect(cheeseAt(atQ1)).toMatchObject({
      priceDelta: 12_000,
      soldOut: { until: expect.any(String) },
    });
    expect(cheeseAt(atQ3)).toMatchObject({ priceDelta: 10_000, soldOut: null });

    // Back to the shared price: `null` removes the branch price.
    await test.http
      .patch(`/branches/${q1}/menu`)
      .set(as(manager, q1))
      .send({ variants: [{ variantId: sizeL?.id, price: null }] })
      .expect(200);
    expect(variantsAt(await snapshot(manager, q1))).toEqual([
      [sizeM?.id, 45_000],
      [sizeL?.id, 55_000],
    ]);
  });

  it('soft-deletes variants and products: gone from the menu and POS, kept in the database', async () => {
    const owner = await login('owner', 'owner-pass-2026');
    const { hotdog } = await buildMenu(owner);
    const [sizeM, sizeL] = hotdog.variants;
    const start = await version(owner, q1);

    // Removing size M from the list soft-deletes it; size L becomes the default.
    const edited = productSchema.parse(
      (
        await test.http
          .patch(`/products/${hotdog.id}`)
          .set(as(owner))
          .send({ variants: [{ id: sizeL?.id, name: { vi: 'Size L' }, price: 55_000 }] })
          .expect(200)
      ).body.data,
    );
    expect(edited.variants.map((variant) => [variant.id, variant.isDefault])).toEqual([
      [sizeL?.id, true],
    ]);
    const [removed] = await test.db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, sizeM?.id ?? ''));
    expect(removed?.deletedAt).toBeInstanceOf(Date);
    const afterEdit = await snapshot(owner, q1);
    expect(afterEdit.version).toBeGreaterThan(start);
    expect(afterEdit.products.find((product) => product.id === hotdog.id)?.variants).toHaveLength(
      1,
    );

    // Deleting the product frees its code and removes it from lists and POS.
    await test.http.delete(`/products/${hotdog.id}`).set(as(owner)).expect(204);
    await test.http.get(`/products/${hotdog.id}`).set(as(owner)).expect(404);
    const list = await test.http
      .get('/products')
      .query({ search: 'HD-002' })
      .set(as(owner))
      .expect(200);
    expect((list.body as { meta: { total: number } }).meta.total).toBe(0);
    const afterDelete = await snapshot(owner, q1);
    expect(afterDelete.version).toBeGreaterThan(afterEdit.version);
    expect(afterDelete.products.some((product) => product.id === hotdog.id)).toBe(false);
    // Groups no product offers any more leave the snapshot too.
    expect(afterDelete.modifierGroups).toEqual([]);
    const [row] = await test.db.select().from(products).where(eq(products.id, hotdog.id));
    expect(row?.deletedAt).toBeInstanceOf(Date);
    await test.http
      .post('/products')
      .set(as(owner))
      .send({
        categoryId: hotdog.categoryId,
        name: { vi: 'Hotdog mới' },
        sku: 'HD-002',
        price: 40_000,
      })
      .expect(201);
  });
});
