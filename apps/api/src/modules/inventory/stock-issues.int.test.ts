import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiPageSchema,
  apiSuccessSchema,
  stockDocumentSchema,
  stockIssueSchema,
} from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { ingredients, stockLevels } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M6-07: write-offs, adjustments, their reversal and the stock document list (INV-23 → 25). */

let test: TestApp;
let branchId: string;
let manager: TestSession;
let breadId: string;

const issueBody = apiSuccessSchema(stockIssueSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  manager = await signInAs(test, 'manager', branchId);
  const [bread] = await test.db
    .insert(ingredients)
    .values({ code: 'NL-002', name: { vi: 'Bánh mì' }, baseUnit: { vi: 'cái' } })
    .returning({ id: ingredients.id });
  breadId = bread?.id ?? '';
  const receipt = await test.http
    .post('/inventory/goods-receipts')
    .set(manager.headers(branchId))
    .send({ id: uuidv7(), lines: [{ ingredientId: breadId, quantity: 100, unitPrice: 2800 }] })
    .expect(201);
  await test.http
    .post(`/inventory/goods-receipts/${String(receipt.body.data.id)}/complete`)
    .set(manager.headers(branchId))
    .send({})
    .expect(200);
});

async function stock() {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(eq(stockLevels.ingredientId, breadId));
  return { quantity: row?.quantity ?? 0, avgCost: row?.avgCost ?? 0 };
}

describe('write-offs and adjustments (INV-23 → 25)', () => {
  it('writes off at the average cost and reverses once', async () => {
    const id = uuidv7();
    const issue = issueBody.parse(
      (
        await test.http
          .post('/inventory/stock-issues')
          .set(manager.headers(branchId))
          .send({ id, reason: 'expired', lines: [{ ingredientId: breadId, quantity: 18 }] })
          .expect(201)
      ).body,
    ).data;
    expect(issue).toMatchObject({
      code: 'XH-Q1-0001',
      kind: 'issue',
      status: 'completed',
      totalValue: -50_400,
      lines: [{ quantity: 18, unitCost: 2800, value: -50_400 }],
    });
    expect(await stock()).toEqual({ quantity: 82, avgCost: 2800 });
    // Sending it again does not write off twice.
    await test.http
      .post('/inventory/stock-issues')
      .set(manager.headers(branchId))
      .send({ id, reason: 'expired', lines: [{ ingredientId: breadId, quantity: 18 }] })
      .expect(201);
    expect(await stock()).toEqual({ quantity: 82, avgCost: 2800 });
    await test.http
      .post(`/inventory/stock-issues/${id}/reverse`)
      .set(manager.headers(branchId))
      .send({ reason: 'Nhầm' })
      .expect(200);
    expect(await stock()).toEqual({ quantity: 100, avgCost: 2800 });
    const again = await test.http
      .post(`/inventory/stock-issues/${id}/reverse`)
      .set(manager.headers(branchId))
      .send({ reason: 'Nhầm' });
    expect(again.body.error.code).toBe('STOCK_DOCUMENT_ALREADY_REVERSED');
  });

  it('adjusts up and down and lists every document of the branch', async () => {
    const adjustment = issueBody.parse(
      (
        await test.http
          .post('/inventory/stock-adjustments')
          .set(manager.headers(branchId))
          .send({
            id: uuidv7(),
            note: 'Đếm lại',
            lines: [{ ingredientId: breadId, quantity: -110 }],
          })
          .expect(201)
      ).body,
    ).data;
    expect(adjustment).toMatchObject({ code: 'DC-Q1-0001', totalValue: -308_000 });
    expect(await stock()).toEqual({ quantity: -10, avgCost: 2800 });
    await test.http
      .post('/inventory/stock-adjustments')
      .set(manager.headers(branchId))
      .send({ id: uuidv7(), note: 'Thừa', lines: [{ ingredientId: breadId, quantity: 15 }] })
      .expect(201);
    expect(await stock()).toEqual({ quantity: 5, avgCost: 2800 });
    const list = apiPageSchema(stockDocumentSchema).parse(
      (await test.http.get('/inventory/documents').set(manager.headers(branchId)).expect(200)).body,
    );
    expect(list.meta.total).toBe(3);
    expect(list.data.map((row) => [row.type, row.code])).toEqual([
      ['adjustment', 'DC-Q1-0002'],
      ['adjustment', 'DC-Q1-0001'],
      ['goods_receipt', 'PN-Q1-0001'],
    ]);
    const unpaid = apiPageSchema(stockDocumentSchema).parse(
      (
        await test.http
          .get('/inventory/documents?unpaidOnly=true')
          .set(manager.headers(branchId))
          .expect(200)
      ).body,
    );
    expect(unpaid.data.map((row) => [row.code, row.paymentStatus, row.value])).toEqual([
      ['PN-Q1-0001', 'unpaid', 280_000],
    ]);
  });

  it('lets the kitchen write off but not adjust, and hides costs from it', async () => {
    const cook = await signInAs(test, 'kitchen', branchId);
    const issue = issueBody.parse(
      (
        await test.http
          .post('/inventory/stock-issues')
          .set(cook.headers(branchId))
          .send({ id: uuidv7(), reason: 'broken', lines: [{ ingredientId: breadId, quantity: 2 }] })
          .expect(201)
      ).body,
    ).data;
    expect([issue.totalValue, issue.lines[0]?.unitCost]).toEqual([null, null]);
    await test.http
      .post('/inventory/stock-adjustments')
      .set(cook.headers(branchId))
      .send({ id: uuidv7(), note: 'x', lines: [{ ingredientId: breadId, quantity: 1 }] })
      .expect(403);
  });
});
