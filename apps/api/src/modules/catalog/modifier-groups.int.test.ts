import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { modifierGroupDetailSchema, modifierGroupSchema, productSchema } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { categories, modifiers, products } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { ModifierGroupDetail } from '@fnb/contract';

let test: TestApp;
let owner: TestSession;
let branchId: string;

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
});

const dataOf = (body: unknown): unknown => (body as { data: unknown }).data;

function errorOf(body: unknown) {
  return (body as { error: { code: string; issues?: { path: string; rule: string }[] } }).error;
}

const SAUCES = {
  name: { vi: 'Chọn sốt', en: 'Sauce' },
  minSelect: 1,
  maxSelect: 1,
  modifiers: [
    { name: { vi: 'Sốt cay' }, isDefault: true },
    { name: { vi: 'Sốt mayo' } },
    { name: { vi: 'Sốt BBQ' }, priceDelta: 5000 },
  ],
};

async function createGroup(body: Record<string, unknown> = SAUCES): Promise<ModifierGroupDetail> {
  const response = await test.http
    .post('/modifier-groups')
    .set(owner.headers())
    .send(body)
    .expect(201);
  return modifierGroupDetailSchema.parse(dataOf(response.body));
}

async function insertProduct(name: string): Promise<string> {
  const [category] = await test.db
    .insert(categories)
    .values({ name: { vi: 'Hotdog' } })
    .returning({ id: categories.id });
  const [row] = await test.db
    .insert(products)
    .values({ categoryId: category?.id ?? '', name: { vi: name }, price: 35_000 })
    .returning({ id: products.id });
  return row?.id ?? '';
}

async function assign(productId: string, groupIds: string[], status = 200) {
  return test.http
    .put(`/products/${productId}/modifier-groups`)
    .set(owner.headers())
    .send({ groupIds })
    .expect(status);
}

describe('modifier groups (MENU-20, 21, 22)', () => {
  it('creates a group with its options in order', async () => {
    const group = await createGroup();
    expect(group).toMatchObject({
      name: { vi: 'Chọn sốt', en: 'Sauce' },
      minSelect: 1,
      maxSelect: 1,
      maxRepeat: 1,
      isRequired: true,
      usedByCount: 0,
      usedBy: [],
    });
    expect(
      group.modifiers.map((option) => [option.name.vi, option.priceDelta, option.isDefault]),
    ).toEqual([
      ['Sốt cay', 0, true],
      ['Sốt mayo', 0, false],
      ['Sốt BBQ', 5000, false],
    ]);
  });

  it('applies the selection rules', async () => {
    const send = async (body: Record<string, unknown>) =>
      errorOf(
        (await test.http.post('/modifier-groups').set(owner.headers()).send(body).expect(400)).body,
      ).issues;

    expect(await send({ ...SAUCES, minSelect: 2, maxSelect: 1 })).toContainEqual({
      path: 'minSelect',
      rule: 'above_max',
    });
    expect(
      await send({ ...SAUCES, minSelect: 4, maxSelect: 5, modifiers: SAUCES.modifiers }),
    ).toEqual([{ path: 'minSelect', rule: 'above_options' }]);
    expect(
      await send({
        ...SAUCES,
        modifiers: [
          { name: { vi: 'A' }, isDefault: true },
          { name: { vi: 'B' }, isDefault: true },
        ],
      }),
    ).toEqual([{ path: 'modifiers', rule: 'too_many_defaults' }]);
  });

  it('allows one option to be picked several times', async () => {
    const toppings = await createGroup({
      name: { vi: 'Thêm topping' },
      maxSelect: 3,
      maxRepeat: 2,
      modifiers: [{ name: { vi: 'Thêm phô mai' }, priceDelta: 10_000 }],
    });
    expect(toppings).toMatchObject({ isRequired: false, maxSelect: 3, maxRepeat: 2 });
  });

  it('edits options as one list and checks the rules on the result', async () => {
    const group = await createGroup();
    const [spicy, mayo] = group.modifiers;

    const response = await test.http
      .patch(`/modifier-groups/${group.id}`)
      .set(owner.headers())
      .send({
        modifiers: [
          { id: mayo?.id, name: { vi: 'Sốt mayo', en: 'Mayo' }, isDefault: true },
          { id: spicy?.id, name: { vi: 'Sốt cay' } },
        ],
      })
      .expect(200);
    const after = modifierGroupDetailSchema.parse(dataOf(response.body));
    expect(after.modifiers.map((option) => [option.id, option.isDefault])).toEqual([
      [mayo?.id, true],
      [spicy?.id, false],
    ]);
    const deleted = await test.db
      .select({ deletedAt: modifiers.deletedAt })
      .from(modifiers)
      .where(eq(modifiers.groupId, group.id));
    expect(deleted.filter((row) => row.deletedAt !== null)).toHaveLength(1);

    const tooFew = await test.http
      .patch(`/modifier-groups/${group.id}`)
      .set(owner.headers())
      .send({ minSelect: 3, maxSelect: 3 })
      .expect(400);
    expect(errorOf(tooFew.body).issues).toEqual([{ path: 'minSelect', rule: 'above_options' }]);
  });

  it('is edited by all-branches groups only and read by any staff', async () => {
    await createGroup();
    const cashier = await signInAs(test, 'cashier', branchId);
    const response = await test.http
      .get('/modifier-groups')
      .set(cashier.headers(branchId))
      .expect(200);
    expect(modifierGroupSchema.array().parse(dataOf(response.body))).toHaveLength(1);
    await test.http
      .post('/modifier-groups')
      .set(cashier.headers(branchId))
      .send(SAUCES)
      .expect(403);
  });
});

describe('assignment to products (MENU-23, 25)', () => {
  it('sets the groups of a product in order and shows where a group is used', async () => {
    const sauces = await createGroup();
    const toppings = await createGroup({
      name: { vi: 'Thêm topping' },
      maxSelect: 3,
      modifiers: [{ name: { vi: 'Thêm phô mai' } }],
    });
    const hotdog = await insertProduct('Hotdog phô mai');
    const burger = await insertProduct('Burger bò');

    const response = await assign(hotdog, [toppings.id, sauces.id]);
    expect(productSchema.parse(dataOf(response.body)).modifierGroupIds).toEqual([
      toppings.id,
      sauces.id,
    ]);
    await assign(burger, [sauces.id]);

    const detail = modifierGroupDetailSchema.parse(
      dataOf(
        (await test.http.get(`/modifier-groups/${sauces.id}`).set(owner.headers(branchId))).body,
      ),
    );
    expect(detail.usedByCount).toBe(2);
    expect(detail.usedBy.map((product) => product.name.vi)).toEqual([
      'Burger bò',
      'Hotdog phô mai',
    ]);

    await assign(hotdog, []);
    const product = await test.http.get(`/products/${hotdog}`).set(owner.headers(branchId));
    expect(productSchema.parse(dataOf(product.body)).modifierGroupIds).toEqual([]);
  });

  it('refuses unknown or repeated groups', async () => {
    const sauces = await createGroup();
    const hotdog = await insertProduct('Hotdog');

    expect(errorOf((await assign(hotdog, [sauces.id, uuidv7()], 400)).body).issues).toEqual([
      { path: 'groupIds.1', rule: 'not_found' },
    ]);
    expect(errorOf((await assign(hotdog, [sauces.id, sauces.id], 400)).body).issues).toEqual([
      { path: 'groupIds.1', rule: 'duplicate' },
    ]);
  });

  it('refuses to delete a group still offered by a product', async () => {
    const sauces = await createGroup();
    const hotdog = await insertProduct('Hotdog');
    await assign(hotdog, [sauces.id]);

    const refused = await test.http
      .delete(`/modifier-groups/${sauces.id}`)
      .set(owner.headers())
      .expect(409);
    expect(errorOf(refused.body).code).toBe('MODIFIER_GROUP_IN_USE');

    await assign(hotdog, []);
    await test.http.delete(`/modifier-groups/${sauces.id}`).set(owner.headers()).expect(204);
    await test.http.get(`/modifier-groups/${sauces.id}`).set(owner.headers(branchId)).expect(404);
  });
});
