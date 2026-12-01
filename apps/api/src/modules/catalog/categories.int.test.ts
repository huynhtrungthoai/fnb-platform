import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { categorySchema } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { auditLogs } from '../audit/schema.js';
import { categories, products } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Category } from '@fnb/contract';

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

async function create(body: Record<string, unknown>): Promise<Category> {
  const response = await test.http.post('/categories').set(owner.headers()).send(body).expect(201);
  return categorySchema.parse((response.body as { data: unknown }).data);
}

async function list(session: TestSession = owner): Promise<Category[]> {
  const response = await test.http.get('/categories').set(session.headers(branchId)).expect(200);
  return categorySchema.array().parse((response.body as { data: unknown }).data);
}

const names = (rows: Category[]) => rows.map((row) => row.name.vi);

function errorOf(body: unknown) {
  return (body as { error: { code: string; issues?: { path: string; rule: string }[] } }).error;
}

describe('access', () => {
  it('lets every default group read and only all-branches groups edit (D-41)', async () => {
    await create({ name: { vi: 'Hotdog' } });
    const cashier = await signInAs(test, 'cashier', branchId);
    const manager = await signInAs(test, 'manager', branchId);

    expect(names(await list(cashier))).toEqual(['Hotdog']);
    await test.http
      .post('/categories')
      .set(manager.headers(branchId))
      .send({ name: { vi: 'Burger' } })
      .expect(403);
  });
});

describe('categories', () => {
  it('creates categories last among their siblings, with bilingual names', async () => {
    const hotdog = await create({ name: { vi: 'Hotdog', en: 'Hotdogs' }, color: 'red' });
    const drinks = await create({ name: { vi: 'Đồ uống', en: '' } });
    const tea = await create({ name: { vi: 'Trà' }, parentId: drinks.id });

    expect(hotdog).toMatchObject({
      name: { vi: 'Hotdog', en: 'Hotdogs' },
      color: 'red',
      sortOrder: 0,
      showOnPos: true,
      showOnline: true,
      productCount: 0,
    });
    expect(drinks.name).toEqual({ vi: 'Đồ uống' });
    expect(drinks.sortOrder).toBe(1);
    expect(tea).toMatchObject({ parentId: drinks.id, sortOrder: 0 });
    expect(names(await list())).toEqual(['Hotdog', 'Đồ uống', 'Trà']);
  });

  it('refuses colours outside the brand palette', async () => {
    const response = await test.http
      .post('/categories')
      .set(owner.headers())
      .send({ name: { vi: 'Combo' }, color: '#ff0000' })
      .expect(400);
    expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
  });

  it('keeps one level of sub-categories (MENU-03)', async () => {
    const drinks = await create({ name: { vi: 'Đồ uống' } });
    const tea = await create({ name: { vi: 'Trà' }, parentId: drinks.id });
    const hotdog = await create({ name: { vi: 'Hotdog' } });

    const underChild = await test.http
      .post('/categories')
      .set(owner.headers())
      .send({ name: { vi: 'Trà sữa' }, parentId: tea.id })
      .expect(400);
    expect(errorOf(underChild.body).issues).toEqual([{ path: 'parentId', rule: 'max_depth' }]);

    const parentUnder = await test.http
      .patch(`/categories/${drinks.id}`)
      .set(owner.headers())
      .send({ parentId: hotdog.id })
      .expect(400);
    expect(errorOf(parentUnder.body).issues).toEqual([{ path: 'parentId', rule: 'max_depth' }]);

    const self = await test.http
      .patch(`/categories/${hotdog.id}`)
      .set(owner.headers())
      .send({ parentId: hotdog.id })
      .expect(400);
    expect(errorOf(self.body).issues).toEqual([{ path: 'parentId', rule: 'self' }]);
  });

  it('moves a category last under its new parent and edits its fields', async () => {
    const drinks = await create({ name: { vi: 'Đồ uống' } });
    await create({ name: { vi: 'Trà' }, parentId: drinks.id });
    const soda = await create({ name: { vi: 'Nước ngọt' } });

    const response = await test.http
      .patch(`/categories/${soda.id}`)
      .set(owner.headers())
      .send({ parentId: drinks.id, showOnline: false, color: 'blue' })
      .expect(200);
    expect(categorySchema.parse((response.body as { data: unknown }).data)).toMatchObject({
      parentId: drinks.id,
      sortOrder: 1,
      showOnline: false,
      color: 'blue',
    });
    expect(names(await list())).toEqual(['Đồ uống', 'Trà', 'Nước ngọt']);
  });

  it('refuses an image that does not exist', async () => {
    const response = await test.http
      .post('/categories')
      .set(owner.headers())
      .send({ name: { vi: 'Hotdog' }, imageMediaId: uuidv7() })
      .expect(400);
    expect(errorOf(response.body).issues).toEqual([{ path: 'imageMediaId', rule: 'not_found' }]);
  });
});

describe('reorder (MENU-02)', () => {
  it('writes the given order of one level', async () => {
    const a = await create({ name: { vi: 'A' } });
    const b = await create({ name: { vi: 'B' } });
    const c = await create({ name: { vi: 'C' } });

    const response = await test.http
      .put('/categories/order')
      .set(owner.headers())
      .send({ parentId: null, categoryIds: [c.id, a.id, b.id] })
      .expect(200);
    expect(names(categorySchema.array().parse((response.body as { data: unknown }).data))).toEqual([
      'C',
      'A',
      'B',
    ]);

    const [audit] = await test.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'category.reorder'));
    expect(audit?.after).toEqual([c.id, a.id, b.id]);
  });

  it('refuses a list that is not exactly the siblings', async () => {
    const a = await create({ name: { vi: 'A' } });
    await create({ name: { vi: 'B' } });

    const response = await test.http
      .put('/categories/order')
      .set(owner.headers())
      .send({ parentId: null, categoryIds: [a.id] })
      .expect(400);
    expect(errorOf(response.body).issues).toEqual([{ path: 'categoryIds', rule: 'mismatch' }]);
  });
});

describe('delete', () => {
  it('refuses a category with products or sub-categories', async () => {
    const drinks = await create({ name: { vi: 'Đồ uống' } });
    const tea = await create({ name: { vi: 'Trà' }, parentId: drinks.id });
    await test.db
      .insert(products)
      .values({ categoryId: tea.id, name: { vi: 'Trà đào' }, price: 25_000 });

    expect((await list()).find((row) => row.id === tea.id)?.productCount).toBe(1);
    for (const id of [drinks.id, tea.id]) {
      const response = await test.http.delete(`/categories/${id}`).set(owner.headers()).expect(409);
      expect(errorOf(response.body).code).toBe('CATEGORY_NOT_EMPTY');
    }
  });

  it('soft-deletes an empty category, which then disappears', async () => {
    const combo = await create({ name: { vi: 'Combo' } });

    await test.http.delete(`/categories/${combo.id}`).set(owner.headers()).expect(204);

    expect(await list()).toEqual([]);
    await test.http.get(`/categories/${combo.id}`).set(owner.headers(branchId)).expect(404);
    const [row] = await test.db
      .select({ deletedAt: categories.deletedAt })
      .from(categories)
      .where(and(eq(categories.id, combo.id)));
    expect(row?.deletedAt).toBeInstanceOf(Date);
  });
});
