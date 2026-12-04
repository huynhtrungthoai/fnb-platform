import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, ingredientGroupSchema, ingredientSchema } from '@fnb/contract';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M6-02: ingredients, groups and purchase units (INV-01, 02). */

let test: TestApp;
let branchId: string;
let owner: TestSession;
let manager: TestSession;

const ingredientBody = apiSuccessSchema(ingredientSchema);
const ingredientsBody = apiSuccessSchema(ingredientSchema.array());
const groupBody = apiSuccessSchema(ingredientGroupSchema);
const groupsBody = apiSuccessSchema(ingredientGroupSchema.array());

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
});

async function createSausage(groupId: string | null = null) {
  const response = await test.http
    .post('/inventory/ingredients')
    .set(owner.headers(branchId))
    .send({
      code: 'nl-001',
      name: { vi: 'Xúc xích heo 15 cm', en: 'Pork sausage' },
      groupId,
      baseUnit: { vi: 'cái', en: 'pc' },
      minStock: 200,
      units: [{ name: { vi: 'Thùng', en: 'Box' }, factor: 50 }],
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return ingredientBody.parse(response.body).data;
}

describe('ingredients (INV-01, 02)', () => {
  it('creates an ingredient with its group and purchase units', async () => {
    const group = groupBody.parse(
      (
        await test.http
          .post('/inventory/ingredient-groups')
          .set(owner.headers(branchId))
          .send({ name: { vi: 'Thịt', en: 'Meat' } })
          .expect(201)
      ).body,
    ).data;
    const sausage = await createSausage(group.id);
    expect(sausage).toMatchObject({
      code: 'NL-001',
      groupId: group.id,
      minStock: 200,
      isActive: true,
      units: [{ name: { vi: 'Thùng', en: 'Box' }, factor: 50 }],
    });
    const groups = groupsBody.parse(
      (await test.http.get('/inventory/ingredient-groups').set(manager.headers(branchId))).body,
    ).data;
    expect(groups).toEqual([expect.objectContaining({ id: group.id, ingredientCount: 1 })]);
    const deleting = await test.http
      .delete(`/inventory/ingredient-groups/${group.id}`)
      .set(owner.headers(branchId));
    expect(deleting.status).toBe(409);
    expect(deleting.body.error.code).toBe('INGREDIENT_GROUP_IN_USE');
  });

  it('refuses a code already used', async () => {
    await createSausage();
    const response = await test.http
      .post('/inventory/ingredients')
      .set(owner.headers(branchId))
      .send({ code: 'NL-001', name: { vi: 'Khác' }, baseUnit: { vi: 'g' } });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INGREDIENT_CODE_TAKEN');
  });

  it('replaces the units, keeps the ones sent with an id, and stops an ingredient', async () => {
    const sausage = await createSausage();
    const box = sausage.units[0];
    const response = await test.http
      .patch(`/inventory/ingredients/${sausage.id}`)
      .set(owner.headers(branchId))
      .send({
        units: [
          { name: { vi: 'Túi', en: 'Bag' }, factor: 10 },
          { id: box?.id, name: { vi: 'Thùng lớn' }, factor: 100 },
        ],
      })
      .expect(200);
    const updated = ingredientBody.parse(response.body).data;
    expect(updated.units.map((unit) => [unit.name.vi, unit.factor])).toEqual([
      ['Túi', 10],
      ['Thùng lớn', 100],
    ]);
    expect(updated.units[1]?.id).toBe(box?.id);

    await test.http
      .patch(`/inventory/ingredients/${sausage.id}`)
      .set(owner.headers(branchId))
      .send({ isActive: false, units: [] })
      .expect(200);
    const active = ingredientsBody.parse(
      (await test.http.get('/inventory/ingredients').set(manager.headers(branchId))).body,
    ).data;
    expect(active).toEqual([]);
    const all = ingredientsBody.parse(
      (
        await test.http
          .get('/inventory/ingredients?includeInactive=true&search=xuc xich')
          .set(manager.headers(branchId))
      ).body,
    ).data;
    expect(all.map((row) => [row.code, row.units.length])).toEqual([['NL-001', 0]]);
  });

  it('rejects quantities with more than three decimals', async () => {
    const response = await test.http
      .post('/inventory/ingredients')
      .set(owner.headers(branchId))
      .send({ code: 'NL-002', name: { vi: 'Sốt' }, baseUnit: { vi: 'ml' }, minStock: 1.2345 });
    expect(response.status).toBe(400);
  });

  it('lets a branch manager read but not edit the shared list', async () => {
    await test.http.get('/inventory/ingredients').set(manager.headers(branchId)).expect(200);
    const response = await test.http
      .post('/inventory/ingredients')
      .set(manager.headers(branchId))
      .send({ code: 'NL-003', name: { vi: 'Bánh' }, baseUnit: { vi: 'cái' } });
    expect(response.status).toBe(403);
    const cashier = await signInAs(test, 'cashier', branchId);
    await test.http.get('/inventory/ingredients').set(cashier.headers(branchId)).expect(403);
  });
});
