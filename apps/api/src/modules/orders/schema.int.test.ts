import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { uuidv7 } from '@fnb/utils';

import { createBranch } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { cashAccounts, cashEntries, cashSessions } from '../cash/schema.js';
import { devices } from '../devices/schema.js';
import { payments } from '../payments/schema.js';
import { orderEvents, orders } from './schema.js';

import type { TestApp } from '../../test/test-app.js';

/** Database rules of the sales, payment and cash tables (M3-07). */

let test: TestApp;
let branchId: string;
let deviceId: string;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  const [device] = await test.db
    .insert(devices)
    .values({
      branchId,
      code: 'Q1-P01',
      name: 'Quầy 1',
      kind: 'pos',
      tokenHash: uuidv7(),
      secretKey: 'secret',
    })
    .returning({ id: devices.id });
  deviceId = device?.id ?? '';
});

/** Postgres error code of a failed statement (23505 unique, 23514 check, 23001 restrict). */
async function failureCode(statement: Promise<unknown>): Promise<string | undefined> {
  try {
    await statement;
    return undefined;
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return cause?.code ?? (error as { code?: string }).code;
  }
}

const ORDER = {
  orderType: 'takeaway' as const,
  status: 'draft' as const,
  paymentStatus: 'unpaid' as const,
  businessDate: '2026-12-02',
  occurredAt: new Date('2026-12-02T03:00:00Z'),
  catalogVersion: 1,
  calcVersion: 1,
  itemsGross: 50_000,
  itemDiscount: 0,
  subtotal: 50_000,
  orderDiscountAmount: 0,
  serviceCharge: 0,
  surchargeTotal: 0,
  taxTotal: 0,
  taxes: [],
  total: 50_000,
  computedTotal: 50_000,
};

async function insertOrder(invoiceNumber: string): Promise<string> {
  const [row] = await test.db
    .insert(orders)
    .values({ ...ORDER, branchId, deviceId, invoiceNumber })
    .returning({ id: orders.id });
  return row?.id ?? '';
}

async function openSession(): Promise<{ sessionId: string; accountId: string }> {
  const [account] = await test.db
    .insert(cashAccounts)
    .values({ branchId, kind: 'drawer', name: 'Két Q1-P01', deviceId })
    .returning({ id: cashAccounts.id });
  const accountId = account?.id ?? '';
  const [session] = await test.db
    .insert(cashSessions)
    .values({
      code: `CA-T-${uuidv7()}`,
      branchId,
      deviceId,
      cashAccountId: accountId,
      status: 'open',
      businessDate: '2026-12-02',
      openedBy: uuidv7(),
      openedAt: new Date(),
      openingFloat: 500_000,
    })
    .returning({ id: cashSessions.id });
  return { sessionId: session?.id ?? '', accountId };
}

describe('orders', () => {
  it('keeps invoice numbers unique', async () => {
    await insertOrder('Q1-P01-000001');
    expect(await failureCode(insertOrder('Q1-P01-000001'))).toBe('23505');
  });

  it('never refunds more than was paid', async () => {
    const orderId = await insertOrder('Q1-P01-000002');
    expect(
      await failureCode(
        test.db
          .update(orders)
          .set({ paidAmount: 10_000, refundedAmount: 20_000 })
          .where(eq(orders.id, orderId)),
      ),
    ).toBe('23514');
  });

  it('keeps the order history append-only', async () => {
    const orderId = await insertOrder('Q1-P01-000003');
    await test.db
      .insert(orderEvents)
      .values({ branchId, orderId, type: 'created', occurredAt: new Date() });
    expect(await failureCode(test.db.delete(orderEvents))).toBe('23001');
    expect(await failureCode(test.db.update(orderEvents).set({ reason: 'x' }))).toBe('23001');
  });

  it('refuses a payment of zero', async () => {
    const orderId = await insertOrder('Q1-P01-000004');
    expect(
      await failureCode(
        test.db.insert(payments).values({
          branchId,
          orderId,
          method: 'cash',
          amount: 0,
          businessDate: '2026-12-02',
          occurredAt: new Date(),
        }),
      ),
    ).toBe('23514');
  });
});

describe('cash', () => {
  it('allows one open session per device', async () => {
    const { accountId } = await openSession();
    expect(
      await failureCode(
        test.db.insert(cashSessions).values({
          code: `CA-T-${uuidv7()}`,
          branchId,
          deviceId,
          cashAccountId: accountId,
          status: 'open',
          businessDate: '2026-12-02',
          openedBy: uuidv7(),
          openedAt: new Date(),
          openingFloat: 0,
        }),
      ),
    ).toBe('23505');
  });

  it('keeps the cash book append-only', async () => {
    const { sessionId, accountId } = await openSession();
    await test.db.insert(cashEntries).values({
      branchId,
      cashAccountId: accountId,
      cashSessionId: sessionId,
      kind: 'pay_in',
      amount: 100_000,
      voucherId: uuidv7(),
      businessDate: '2026-12-02',
      occurredAt: new Date(),
    });
    expect(await failureCode(test.db.update(cashEntries).set({ amount: 1 }))).toBe('23001');
    expect(await failureCode(test.db.delete(cashEntries))).toBe('23001');
  });

  it('ties a drawer to exactly one device', async () => {
    expect(
      await failureCode(
        test.db.insert(cashAccounts).values({ branchId, kind: 'drawer', name: 'x' }),
      ),
    ).toBe('23514');
    expect(
      await failureCode(
        test.db
          .insert(cashAccounts)
          .values({ branchId, kind: 'safe', name: 'Két chính', deviceId }),
      ),
    ).toBe('23514');
  });
});
