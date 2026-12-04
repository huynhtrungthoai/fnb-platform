import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  productCostSchema,
  productRecipesSchema,
  recipeOverviewItemSchema,
  recipeVersionSchema,
} from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { seedTestMenu } from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { RecipesService, recipeKey } from './recipes.service.js';
import { ingredients } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M6-05: versioned recipes of products, variants and options; product cost (INV-10 → 14). */

let test: TestApp;
let branchId: string;
let owner: TestSession;
let manager: TestSession;
let menu: TestMenu;
let breadId: string;
let sausageId: string;
let milkId: string;

const versionBody = apiSuccessSchema(recipeVersionSchema);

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
  manager = await signInAs(test, 'manager', branchId);
  menu = await seedTestMenu(test);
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
});

async function save(body: object, session = owner) {
  const response = await test.http
    .put('/inventory/recipes')
    .set(session.headers(branchId))
    .send(body);
  return response;
}

describe('recipes (INV-10 → 14)', () => {
  it('saves versions that apply from the moment they are saved', async () => {
    const first = versionBody.parse(
      (
        await save({
          targetType: 'product',
          targetId: menu.hotdog.id,
          items: [
            { ingredientId: breadId, quantity: 1 },
            { ingredientId: sausageId, quantity: 1, wastePercent: 2.5 },
          ],
        }).then((response) => {
          expect(response.status, JSON.stringify(response.body)).toBe(200);
          return response;
        })
      ).body,
    ).data;
    expect(first).toMatchObject({ version: 1, items: [{ quantity: 1 }, { wastePercent: 2.5 }] });
    // The same items again make no new version.
    const same = versionBody.parse(
      (
        await save({
          targetType: 'product',
          targetId: menu.hotdog.id,
          items: [
            { ingredientId: breadId, quantity: 1 },
            { ingredientId: sausageId, quantity: 1, wastePercent: 2.5 },
          ],
        })
      ).body,
    ).data;
    expect(same.id).toBe(first.id);
    const second = versionBody.parse(
      (
        await save({
          targetType: 'product',
          targetId: menu.hotdog.id,
          items: [{ ingredientId: breadId, quantity: 1 }],
        })
      ).body,
    ).data;
    expect(second.version).toBe(2);

    const recipes = test.app.get(RecipesService);
    const target = [{ targetType: 'product' as const, targetId: menu.hotdog.id }];
    const before = await recipes.effectiveAt(target, new Date(first.effectiveFrom));
    const now = await recipes.effectiveAt(target, new Date());
    const earlier = await recipes.effectiveAt(target, new Date('2020-01-01'));
    expect(before.get(recipeKey('product', menu.hotdog.id))?.version).toBe(1);
    expect(now.get(recipeKey('product', menu.hotdog.id))?.version).toBe(2);
    expect(earlier.size).toBe(0);

    const history = apiSuccessSchema(recipeVersionSchema.array()).parse(
      (
        await test.http
          .get(`/inventory/recipes/history?targetType=product&targetId=${menu.hotdog.id}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(history.map((row) => row.version)).toEqual([2, 1]);
  });

  it('lists which products deduct stock and which do not (INV-14)', async () => {
    await save({
      targetType: 'variant',
      targetId: menu.coffee.variants.m,
      items: [{ ingredientId: milkId, quantity: 30 }],
    });
    const list = () =>
      test.http
        .get('/inventory/recipes')
        .set(manager.headers(branchId))
        .expect(200)
        .then(
          (response) =>
            apiSuccessSchema(recipeOverviewItemSchema.array()).parse(response.body).data,
        );
    expect((await list()).map((row) => [row.productId, row.status, row.missingVariantIds])).toEqual(
      [
        [menu.hotdog.id, 'missing', []],
        [menu.coffee.id, 'partial', [menu.coffee.variants.l]],
      ],
    );
    // A product recipe serves its variants without their own.
    await save({
      targetType: 'product',
      targetId: menu.coffee.id,
      items: [{ ingredientId: milkId, quantity: 40 }],
    });
    expect((await list()).find((row) => row.productId === menu.coffee.id)?.status).toBe('complete');
  });

  it('gives the current recipes of a product with its options, and its cost', async () => {
    await save({
      targetType: 'variant',
      targetId: menu.coffee.variants.l,
      items: [{ ingredientId: milkId, quantity: 40, wastePercent: 5 }],
    });
    await save({
      targetType: 'modifier',
      targetId: menu.coffee.extraShot.id,
      items: [{ ingredientId: milkId, quantity: 10 }],
    });
    const current = apiSuccessSchema(productRecipesSchema).parse(
      (
        await test.http
          .get(`/inventory/recipes/products/${menu.coffee.id}`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(current.product).toBeNull();
    expect(current.variants.map((row) => [row.variantId, row.recipe?.version ?? 0])).toEqual([
      [menu.coffee.variants.m, 0],
      [menu.coffee.variants.l, 1],
    ]);
    expect(current.modifiers.map((row) => [row.modifierId, row.recipe?.version ?? 0])).toEqual([
      [menu.coffee.lessSugar, 0],
      [menu.coffee.extraShot.id, 1],
    ]);

    const warehouse = await test.app.get(WarehousesService).defaultFor(branchId);
    const ledger = test.app.get(StockLedgerService);
    await test.db.transaction((tx) =>
      ledger.post(tx, {
        branchId,
        warehouseId: warehouse.id,
        sourceType: 'goods_receipt',
        sourceId: uuidv7(),
        sourceCode: null,
        occurredAt: new Date(),
        businessDate: '2026-12-04',
        createdBy: null,
        entries: [{ ingredientId: milkId, kind: 'receipt', quantity: 1000, unitCost: 100 }],
      }),
    );
    const cost = apiSuccessSchema(productCostSchema).parse(
      (
        await test.http
          .get(`/inventory/recipes/products/${menu.coffee.id}/cost`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    // L: 40 ml + 5 % waste = 42 ml at 100 = 4,200 against 35,000.
    expect(cost.lines).toEqual([
      {
        variantId: menu.coffee.variants.m,
        price: 30_000,
        cost: 0,
        hasRecipe: false,
        costPercent: 0,
        grossMargin: 30_000,
      },
      {
        variantId: menu.coffee.variants.l,
        price: 35_000,
        cost: 4200,
        hasRecipe: true,
        costPercent: 12,
        grossMargin: 30_800,
      },
    ]);
    expect(cost.modifiers.find((row) => row.modifierId === menu.coffee.extraShot.id)).toEqual({
      modifierId: menu.coffee.extraShot.id,
      priceDelta: 10_000,
      cost: 1000,
      hasRecipe: true,
    });
    const keeper = await signInAs(test, 'stock_keeper', branchId);
    await test.http
      .get(`/inventory/recipes/products/${menu.coffee.id}/cost`)
      .set(keeper.headers(branchId))
      .expect(403);
  });

  it('refuses unknown targets, duplicate ingredients and branch-level editors', async () => {
    const unknown = await save({ targetType: 'variant', targetId: uuidv7(), items: [] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('RECIPE_TARGET_INVALID');
    const twice = await save({
      targetType: 'product',
      targetId: menu.hotdog.id,
      items: [
        { ingredientId: breadId, quantity: 1 },
        { ingredientId: breadId, quantity: 2 },
      ],
    });
    expect(twice.status).toBe(400);
    const denied = await save(
      {
        targetType: 'product',
        targetId: menu.hotdog.id,
        items: [{ ingredientId: breadId, quantity: 1 }],
      },
      manager,
    );
    expect(denied.status).toBe(403);
  });
});
