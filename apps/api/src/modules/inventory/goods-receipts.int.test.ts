import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, goodsReceiptSchema } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { cashAccountBalances, cashAccounts, cashEntries } from '../cash/schema.js';
import { media } from '../media/schema.js';
import { ingredients, ingredientUnits, stockLevels, stockMovements } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M6-06: goods receipts, completing, paying and reversing (INV-20 → 22, 25). */

let test: TestApp;
let branchId: string;
let manager: TestSession;
let breadId: string;
let bagId: string;
let safeId: string;

const receiptBody = apiSuccessSchema(goodsReceiptSchema);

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
    .values({ code: 'NL-002', name: { vi: 'Bánh mì' }, baseUnit: { vi: 'cái', en: 'pc' } })
    .returning({ id: ingredients.id });
  breadId = bread?.id ?? '';
  const [bag] = await test.db
    .insert(ingredientUnits)
    .values({ ingredientId: breadId, name: { vi: 'Túi', en: 'Bag' }, factor: 10 })
    .returning({ id: ingredientUnits.id });
  bagId = bag?.id ?? '';
  const [safe] = await test.db
    .insert(cashAccounts)
    .values({ branchId, kind: 'safe', name: 'Két chính' })
    .returning({ id: cashAccounts.id });
  safeId = safe?.id ?? '';
});

async function draft(lines: object[], session = manager) {
  const response = await test.http
    .post('/inventory/goods-receipts')
    .set(session.headers(branchId))
    .send({ id: uuidv7(), lines });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return receiptBody.parse(response.body).data;
}

async function level() {
  const [row] = await test.db
    .select()
    .from(stockLevels)
    .where(eq(stockLevels.ingredientId, breadId));
  return { quantity: row?.quantity ?? 0, avgCost: row?.avgCost ?? 0 };
}

describe('goods receipts (INV-20 → 22, 25)', () => {
  it('drafts with a branch code, books only when completed, and moves the average', async () => {
    // 10 bags of 10 at 28,000 a bag, 10,000 off: 270,000 for 100 pieces = 2,700 a piece.
    const first = await draft([
      { ingredientId: breadId, unitId: bagId, quantity: 10, unitPrice: 28_000, discount: 10_000 },
    ]);
    expect(first).toMatchObject({
      code: 'PN-Q1-0001',
      status: 'draft',
      total: 270_000,
      lines: [{ unitName: { vi: 'Túi', en: 'Bag' }, baseQuantity: 100, lineTotal: 270_000 }],
    });
    expect(await level()).toEqual({ quantity: 0, avgCost: 0 });
    const done = receiptBody.parse(
      (
        await test.http
          .post(`/inventory/goods-receipts/${first.id}/complete`)
          .set(manager.headers(branchId))
          .send({})
          .expect(200)
      ).body,
    ).data;
    expect(done).toMatchObject({ status: 'completed', paymentStatus: 'unpaid' });
    expect(await level()).toEqual({ quantity: 100, avgCost: 2700 });

    const second = await draft([
      { ingredientId: breadId, unitId: null, quantity: 100, unitPrice: 2900 },
    ]);
    expect(second.code).toBe('PN-Q1-0002');
    await test.http
      .post(`/inventory/goods-receipts/${second.id}/complete`)
      .set(manager.headers(branchId))
      .send({})
      .expect(200);
    expect(await level()).toEqual({ quantity: 200, avgCost: 2800 });

    // A completed receipt is not edited; it is reversed at its own cost.
    const editing = await test.http
      .patch(`/inventory/goods-receipts/${second.id}`)
      .set(manager.headers(branchId))
      .send({ note: 'sửa' });
    expect(editing.body.error.code).toBe('STOCK_DOCUMENT_NOT_DRAFT');
    const reversed = receiptBody.parse(
      (
        await test.http
          .post(`/inventory/goods-receipts/${second.id}/reverse`)
          .set(manager.headers(branchId))
          .send({ reason: 'Nhập trùng' })
          .expect(200)
      ).body,
    ).data;
    expect(reversed).toMatchObject({ status: 'reversed', reverseReason: 'Nhập trùng' });
    expect(await level()).toEqual({ quantity: 100, avgCost: 2700 });
    const again = await test.http
      .post(`/inventory/goods-receipts/${second.id}/reverse`)
      .set(manager.headers(branchId))
      .send({ reason: 'lần hai' });
    expect(again.body.error.code).toBe('STOCK_DOCUMENT_ALREADY_REVERSED');
    const reversals = await test.db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.kind, 'reversal'), eq(stockMovements.sourceId, second.id)));
    expect(reversals.map((row) => [row.quantity, row.unitCost, row.sourceCode])).toEqual([
      [-100, 2900, 'PN-Q1-0002'],
    ]);
  });

  it('pays the supplier from a fund with a PC voucher, once', async () => {
    const receipt = await draft([{ ingredientId: breadId, quantity: 50, unitPrice: 3000 }]);
    const paid = receiptBody.parse(
      (
        await test.http
          .post(`/inventory/goods-receipts/${receipt.id}/complete`)
          .set(manager.headers(branchId))
          .send({ payment: { accountId: safeId } })
          .expect(200)
      ).body,
    ).data;
    expect(paid).toMatchObject({
      paymentStatus: 'paid',
      paidAccountId: safeId,
      cashVoucherCode: 'PC-Q1-0001',
    });
    const [balance] = await test.db
      .select()
      .from(cashAccountBalances)
      .where(eq(cashAccountBalances.cashAccountId, safeId));
    expect(balance?.balance).toBe(-150_000);
    const entries = await test.db
      .select()
      .from(cashEntries)
      .where(eq(cashEntries.sourceId, receipt.id));
    expect(entries.map((row) => [row.kind, row.amount])).toEqual([['payment', -150_000]]);
    const twice = await test.http
      .post(`/inventory/goods-receipts/${receipt.id}/pay`)
      .set(manager.headers(branchId))
      .send({ accountId: safeId });
    expect(twice.body.error.code).toBe('GOODS_RECEIPT_ALREADY_PAID');
  });

  it('lets a stock keeper receive goods and pay the supplier without cashbook.create (D-67)', async () => {
    const keeper = await signInAs(test, 'stock_keeper', branchId);
    const funds = await test.http
      .get('/inventory/payment-accounts')
      .set(keeper.headers(branchId))
      .expect(200);
    expect(funds.body.data).toEqual([{ id: safeId, kind: 'safe', name: 'Két chính' }]);
    const receipt = await draft([{ ingredientId: breadId, quantity: 5, unitPrice: 3000 }], keeper);
    const paid = await test.http
      .post(`/inventory/goods-receipts/${receipt.id}/complete`)
      .set(keeper.headers(branchId))
      .send({ payment: { accountId: safeId } });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    const done = receiptBody.parse(paid.body).data;
    expect(done.paymentStatus).toBe('paid');
    expect(done.cashVoucherCode).toMatch(/^PC-Q1-/);
    expect(await level()).toEqual({ quantity: 5, avgCost: 3000 });
    const cook = await signInAs(test, 'kitchen', branchId);
    await test.http.get('/inventory/payment-accounts').set(cook.headers(branchId)).expect(403);
    // A kitchen member sees the receipt but not its prices.
    const seen = receiptBody.parse(
      (
        await test.http
          .get(`/inventory/goods-receipts/${receipt.id}`)
          .set(cook.headers(branchId))
          .expect(200)
      ).body,
    ).data;
    expect([seen.total, seen.lines[0]?.unitPrice]).toEqual([null, null]);
  });

  it('refuses an empty receipt, a foreign unit, and keeps the number of a deleted draft', async () => {
    const empty = await draft([]);
    const completing = await test.http
      .post(`/inventory/goods-receipts/${empty.id}/complete`)
      .set(manager.headers(branchId))
      .send({});
    expect(completing.body.error.code).toBe('STOCK_DOCUMENT_EMPTY');
    await test.http
      .delete(`/inventory/goods-receipts/${empty.id}`)
      .set(manager.headers(branchId))
      .expect(204);
    const [other] = await test.db
      .insert(ingredients)
      .values({ code: 'NL-009', name: { vi: 'Sốt' }, baseUnit: { vi: 'ml' } })
      .returning({ id: ingredients.id });
    const foreign = await test.http
      .post('/inventory/goods-receipts')
      .set(manager.headers(branchId))
      .send({
        id: uuidv7(),
        lines: [{ ingredientId: other?.id, unitId: bagId, quantity: 1, unitPrice: 1 }],
      });
    expect(foreign.body.error.code).toBe('INGREDIENT_UNIT_INVALID');
    const next = await draft([]);
    expect(next.code).toBe('PN-Q1-0002');
  });

  it('keeps an invoice photo only when it was uploaded for a goods receipt (M6-13)', async () => {
    const image = (purpose: 'menu_image' | 'stock_invoice') => ({
      purpose,
      storageKey: `media/${purpose}`,
      thumbKey: `media/${purpose}-thumb`,
      contentType: 'image/webp',
      width: 10,
      height: 10,
      sizeBytes: 100,
      originalBytes: 100,
    });
    const [menuImage, invoice] = await test.db
      .insert(media)
      .values([image('menu_image'), image('stock_invoice')])
      .returning({ id: media.id });
    const wrong = await test.http
      .post('/inventory/goods-receipts')
      .set(manager.headers(branchId))
      .send({ id: uuidv7(), invoiceMediaId: menuImage?.id });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.issues).toEqual([{ path: 'invoiceMediaId', rule: 'not_found' }]);
    const receipt = await draft([]);
    const patched = await test.http
      .patch(`/inventory/goods-receipts/${receipt.id}`)
      .set(manager.headers(branchId))
      .send({ invoiceMediaId: invoice?.id });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(receiptBody.parse(patched.body).data.invoiceMediaId).toBe(invoice?.id);
  });
});
