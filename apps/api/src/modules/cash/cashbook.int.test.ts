import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  apiSuccessSchema,
  cashAccountSchema,
  cashBookSchema,
  cashCategorySchema,
  cashEntrySchema,
} from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { CashAccount, CashCategory, CreateCashVoucherInput } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-13: funds, categories, vouchers and the cash book (CASH-20 → 26). */

let test: TestApp;
let branchId: string;
/** Accountant of every branch: manages funds and categories, voids vouchers. */
let accountant: TestSession;
/** Manager of the branch: makes vouchers, cannot void them. */
let manager: TestSession;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  accountant = await signInAs(test, 'accountant', null);
  manager = await signInAs(test, 'manager', branchId);
});

const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;
const today = new Date().toISOString().slice(0, 10);

async function account(kind: 'safe' | 'bank', name: string): Promise<CashAccount> {
  const response = await test.http
    .post('/cash-accounts')
    .set(accountant.headers(branchId))
    .send({ kind, name })
    .expect(201);
  return apiSuccessSchema(cashAccountSchema).parse(response.body).data;
}

async function category(kind: 'income' | 'expense', vi: string): Promise<CashCategory> {
  const response = await test.http
    .post('/cash-categories')
    .set(accountant.headers())
    .send({ kind, name: { vi } })
    .expect(201);
  return apiSuccessSchema(cashCategorySchema).parse(response.body).data;
}

function voucher(body: Partial<CreateCashVoucherInput>, session = manager) {
  return test.http
    .post('/cash-vouchers')
    .set(session.headers(branchId))
    .send({ id: uuidv7(), kind: 'receipt', amount: 100_000, ...body });
}

describe('cash book', () => {
  it('records receipts, payments and transfers, and voids a voucher by reversal', async () => {
    const safe = await account('safe', 'Két chính');
    const bank = await account('bank', 'Vietcombank');
    const income = await category('income', 'Thu khác');
    const expense = await category('expense', 'Tiền điện');

    await voucher({ accountId: safe.id, amount: 2_000_000, categoryId: income.id }).expect(201);
    const bill = await voucher({
      kind: 'payment',
      accountId: safe.id,
      amount: 300_000,
      categoryId: expense.id,
      counterparty: 'EVN',
    }).expect(201);
    const transfer = await voucher({
      kind: 'transfer',
      accountId: safe.id,
      toAccountId: bank.id,
      amount: 1_000_000,
    }).expect(201);
    expect(
      apiSuccessSchema(cashEntrySchema.array())
        .parse(transfer.body)
        .data.map((line) => line.amount),
    ).toEqual([-1_000_000, 1_000_000]);

    const billId =
      apiSuccessSchema(cashEntrySchema.array()).parse(bill.body).data[0]?.voucherId ?? '';
    const denied = await test.http
      .post(`/cash-vouchers/${billId}/void`)
      .set(manager.headers(branchId))
      .send({ reason: 'Nhập nhầm' });
    expect(errorOf(denied).code).toBe('PERMISSION_DENIED');
    await test.http
      .post(`/cash-vouchers/${billId}/void`)
      .set(accountant.headers(branchId))
      .send({ reason: 'Nhập nhầm' })
      .expect(200);
    const again = await test.http
      .post(`/cash-vouchers/${billId}/void`)
      .set(accountant.headers(branchId))
      .send({ reason: 'Nhập nhầm' });
    expect(errorOf(again).code).toBe('CASH_ENTRY_NOT_VOIDABLE');

    const book = await test.http
      .get(`/cash-book?accountId=${safe.id}&from=${today}&to=${today}`)
      .set(manager.headers(branchId))
      .expect(200);
    const data = apiSuccessSchema(cashBookSchema).parse(book.body).data;
    expect(data).toMatchObject({
      openingBalance: 0,
      totalIn: 2_300_000,
      totalOut: 1_300_000,
      closingBalance: 1_000_000,
      account: { balance: 1_000_000 },
    });
    // Admin BH4 (M3-28): each line names who wrote it.
    expect(data.entries.every((line) => line.createdByName !== null)).toBe(true);
    expect(data.entries.map((line) => [line.kind, line.isReversed])).toEqual([
      ['receipt', false],
      ['payment', true],
      ['transfer_out', false],
      ['reversal', false],
    ]);
    // M3-41: each voucher has a code of its kind from the branch counter; a reversal line shows
    // the code of the voucher it cancels.
    expect(data.entries.map((line) => line.documentCode)).toEqual([
      'PT-Q1-0001',
      'PC-Q1-0001',
      'CQ-Q1-0001',
      'PC-Q1-0001',
    ]);
    const second = await voucher({ accountId: safe.id, categoryId: income.id }).expect(201);
    expect(apiSuccessSchema(cashEntrySchema.array()).parse(second.body).data[0]).toMatchObject({
      documentCode: 'PT-Q1-0002',
    });
  });

  it('numbers vouchers per branch, one at a time under concurrent requests', async () => {
    const other = await createBranch(test, 'Q2');
    const otherManager = await signInAs(test, 'manager', other);
    const safe = await account('safe', 'Két chính');
    const income = await category('income', 'Thu khác');
    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        voucher({ accountId: safe.id, categoryId: income.id }).expect(201),
      ),
    );
    const codes = responses
      .map((response) => apiSuccessSchema(cashEntrySchema.array()).parse(response.body).data[0])
      .map((line) => line?.documentCode)
      .sort();
    expect(codes).toEqual([1, 2, 3, 4, 5, 6].map((n) => `PT-Q1-000${String(n)}`));

    const otherSafe = await test.http
      .post('/cash-accounts')
      .set(accountant.headers(other))
      .send({ kind: 'safe', name: 'Két chính' })
      .expect(201);
    const otherId = apiSuccessSchema(cashAccountSchema).parse(otherSafe.body).data.id;
    const first = await voucher(
      { accountId: otherId, categoryId: income.id, kind: 'receipt' },
      otherManager,
    )
      .set(otherManager.headers(other))
      .expect(201);
    expect(apiSuccessSchema(cashEntrySchema.array()).parse(first.body).data[0]).toMatchObject({
      documentCode: 'PT-Q2-0001',
    });
  });

  it('checks the category and the fund of a voucher', async () => {
    const safe = await account('safe', 'Két chính');
    const expense = await category('expense', 'Tiền điện');
    const wrong = await voucher({ accountId: safe.id, categoryId: expense.id });
    expect(errorOf(wrong).code).toBe('CASH_CATEGORY_MISMATCH');
    await test.http
      .patch(`/cash-accounts/${safe.id}`)
      .set(accountant.headers(branchId))
      .send({ isActive: false })
      .expect(200);
    const closed = await voucher({ kind: 'payment', accountId: safe.id, categoryId: expense.id });
    expect(errorOf(closed).code).toBe('CASH_ACCOUNT_INACTIVE');
  });

  it('keeps funds and categories for all-branches groups', async () => {
    const response = await test.http
      .post('/cash-accounts')
      .set(manager.headers(branchId))
      .send({ kind: 'safe', name: 'Két' });
    expect(errorOf(response).code).toBe('PERMISSION_DENIED');
  });
});
