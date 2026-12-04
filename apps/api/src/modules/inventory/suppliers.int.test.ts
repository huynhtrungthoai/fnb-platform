import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  ingredientSchema,
  supplierPriceSchema,
  supplierSchema,
  warehouseSchema,
} from '@fnb/contract';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M6-03: suppliers (INV-03) and the default warehouse of a branch (INV-04). */

let test: TestApp;
let branchId: string;
let owner: TestSession;
let manager: TestSession;

const supplierBody = apiSuccessSchema(supplierSchema);
const suppliersBody = apiSuccessSchema(supplierSchema.array());
const warehousesBody = apiSuccessSchema(warehouseSchema.array());

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1', 'Quận 1');
  owner = await signInAs(test, 'owner', null);
  manager = await signInAs(test, 'manager', branchId);
});

describe('suppliers (INV-03)', () => {
  it('creates a supplier with its usual ingredients and stops it', async () => {
    const ingredient = apiSuccessSchema(ingredientSchema).parse(
      (
        await test.http
          .post('/inventory/ingredients')
          .set(owner.headers(branchId))
          .send({ code: 'NL-001', name: { vi: 'Xúc xích' }, baseUnit: { vi: 'cái' } })
          .expect(201)
      ).body,
    ).data;
    const created = supplierBody.parse(
      (
        await test.http
          .post('/inventory/suppliers')
          .set(owner.headers(branchId))
          .send({ name: 'CP Foods', phone: '0908112233', ingredientIds: [ingredient.id] })
          .expect(201)
      ).body,
    ).data;
    expect(created).toMatchObject({
      name: 'CP Foods',
      phone: '0908112233',
      contactName: null,
      ingredientIds: [ingredient.id],
      lastReceiptAt: null,
      isActive: true,
    });
    const read = apiSuccessSchema(ingredientSchema).parse(
      (
        await test.http
          .get(`/inventory/ingredients/${ingredient.id}`)
          .set(manager.headers(branchId))
      ).body,
    ).data;
    expect(read.supplierIds).toEqual([created.id]);

    await test.http
      .patch(`/inventory/suppliers/${created.id}`)
      .set(owner.headers(branchId))
      .send({ isActive: false, ingredientIds: [] })
      .expect(200);
    const active = suppliersBody.parse(
      (await test.http.get('/inventory/suppliers').set(manager.headers(branchId))).body,
    ).data;
    expect(active).toEqual([]);
    const all = suppliersBody.parse(
      (
        await test.http
          .get('/inventory/suppliers?includeInactive=true')
          .set(manager.headers(branchId))
      ).body,
    ).data;
    expect(all.map((row) => [row.name, row.isActive, row.ingredientIds])).toEqual([
      ['CP Foods', false, []],
    ]);
    const prices = apiSuccessSchema(supplierPriceSchema.array()).parse(
      (
        await test.http
          .get(`/inventory/suppliers/${created.id}/prices`)
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect(prices).toEqual([]);
  });

  it('leaves suppliers to all-branches groups', async () => {
    const response = await test.http
      .post('/inventory/suppliers')
      .set(manager.headers(branchId))
      .send({ name: 'Mega Market' });
    expect(response.status).toBe(403);
  });
});

describe('warehouses (INV-04)', () => {
  it('makes one default warehouse per branch on first use', async () => {
    const first = warehousesBody.parse(
      (await test.http.get('/inventory/warehouses').set(manager.headers(branchId)).expect(200))
        .body,
    ).data;
    const second = warehousesBody.parse(
      (await test.http.get('/inventory/warehouses').set(manager.headers(branchId))).body,
    ).data;
    expect(first).toEqual([
      expect.objectContaining({
        branchId,
        isDefault: true,
        name: { vi: 'Kho Quận 1', en: 'Quận 1 store' },
      }),
    ]);
    expect(second[0]?.id).toBe(first[0]?.id);
  });
});
