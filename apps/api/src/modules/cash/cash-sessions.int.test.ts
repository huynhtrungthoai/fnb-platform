import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  cashSessionListItemSchema,
  APPROVAL_HEADER,
  apiErrorSchema,
  apiSuccessSchema,
  approvalSchema,
  carryOverResultSchema,
  cashSessionReportSchema,
  currentCashSessionSchema,
  orderSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createAccount, createBranch, openSession } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { deviceSyncStates } from '../sync/schema.js';
import { CashSessionsService } from './cash-sessions.service.js';
import { cashAccounts } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { CashSessionReport, Order } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-12: cashier sessions (CASH-01 → 10). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let managerId: string;
let counter = 0;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  device = await createDevice(test, branchId, 'Q1-P01');
  menu = await seedTestMenu(test);
  cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
  managerId = await createAccount(test, {
    username: 'manager',
    pin: '135790',
    role: { code: 'manager', branchId },
  });
  manager = await openSession(test, managerId, { deviceId: device.id });
  counter = 0;
});

const reportBody = apiSuccessSchema(cashSessionReportSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

async function openDrawer(openingFloat = 500_000, session = cashier): Promise<CashSessionReport> {
  const response = await test.http
    .post('/cash-sessions')
    .set(session.headers(branchId))
    .send({ id: uuidv7(), openingFloat });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return reportBody.parse(response.body).data;
}

async function newOrder(pay: boolean): Promise<Order> {
  counter += 1;
  const id = uuidv7();
  await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id,
      invoiceNumber: invoiceNumber(device.code, counter),
      orderType: 'takeaway',
      lines: [hotdogLine(menu)],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 45_000,
    })
    .expect(201);
  const response = pay
    ? await test.http
        .post(`/orders/${id}/payments`)
        .set(cashier.headers(branchId))
        .send({ id: uuidv7(), method: 'cash', amount: 45_000, tipAmount: 5_000 })
        .expect(201)
    : await test.http.get(`/orders/${id}`).set(cashier.headers(branchId)).expect(200);
  return apiSuccessSchema(orderSchema).parse(response.body).data;
}

function close(sessionId: string, body: Record<string, unknown>, session = cashier) {
  return test.http
    .post(`/cash-sessions/${sessionId}/close`)
    .set(session.headers(branchId))
    .send(body);
}

describe('opening', () => {
  it('opens one session per device, on the drawer of the device', async () => {
    const report = await openDrawer();
    expect(report.session).toMatchObject({ status: 'open', openingFloat: 500_000 });
    const [drawer] = await test.db
      .select()
      .from(cashAccounts)
      .where(eq(cashAccounts.deviceId, device.id));
    expect(drawer).toMatchObject({ kind: 'drawer', name: 'Két Q1-P01' });
    const again = await test.http
      .post('/cash-sessions')
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), openingFloat: 0 });
    expect(errorOf(again).code).toBe('CASH_SESSION_ALREADY_OPEN');
  });

  it('opens no session on a device without a drawer', async () => {
    const handheld = await createDevice(test, branchId, 'Q1-H01', 'handheld');
    const waiter = await signInOnDevice(test, 'cashier', branchId, handheld.id);
    const response = await test.http
      .post('/cash-sessions')
      .set(waiter.headers(branchId))
      .send({ id: uuidv7(), openingFloat: 0 });
    expect(errorOf(response).code).toBe('DEVICE_HAS_NO_DRAWER');
  });
});

describe('during the session', () => {
  it('shows what was taken, and the expected cash only to who may see it', async () => {
    await openDrawer();
    await newOrder(true);
    const forCashier = await test.http
      .get('/cash-sessions/current')
      .set(cashier.headers(branchId))
      .expect(200);
    expect(apiSuccessSchema(currentCashSessionSchema).parse(forCashier.body).data).toMatchObject({
      orderCount: 1,
      revenue: 45_000,
      tips: 5_000,
      expectedCash: null,
    });
    const forManager = await test.http
      .get('/cash-sessions/current')
      .set(manager.headers(branchId))
      .expect(200);
    expect(
      apiSuccessSchema(currentCashSessionSchema).parse(forManager.body).data?.expectedCash,
    ).toBe(550_000);
  });

  it('puts cash in and takes it out within the limit, above it with an approval', async () => {
    const { session } = await openDrawer();
    const path = `/cash-sessions/${session.id}/movements`;
    await test.http
      .post(path)
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), kind: 'pay_in', amount: 100_000, reason: 'Tiền lẻ' })
      .expect(201);
    const body = { id: uuidv7(), kind: 'pay_out', amount: 300_000, reason: 'Nộp két chính' };
    const refused = await test.http.post(path).set(cashier.headers(branchId)).send(body);
    expect(errorOf(refused)).toMatchObject({ code: 'LIMIT_EXCEEDED', params: { limit: 200_000 } });
    const approval = await test.http
      .post('/approvals')
      .set(cashier.headers(branchId))
      .send({
        permission: 'cash.pay_in_out',
        approverUserId: managerId,
        pin: '135790',
        reason: 'Nộp',
      })
      .expect(201);
    const token = apiSuccessSchema(approvalSchema).parse(approval.body).data.token;
    const response = await test.http
      .post(path)
      .set({ ...cashier.headers(branchId), [APPROVAL_HEADER]: token })
      .send(body)
      .expect(201);
    expect(reportBody.parse(response.body).data).toMatchObject({ payIn: 100_000, payOut: 300_000 });
  });
});

describe('closing', () => {
  it('needs unpaid orders carried over, a note for a difference, then waits for approval', async () => {
    const { session } = await openDrawer();
    await newOrder(true);
    const unpaid = await newOrder(false);
    expect(unpaid.cashSessionId).toBe(session.id);

    const blocked = await close(session.id, { countedAmount: 550_000 });
    expect(errorOf(blocked)).toMatchObject({
      code: 'CASH_SESSION_HAS_UNPAID_ORDERS',
      params: { count: 1 },
    });
    const denied = await test.http
      .post(`/cash-sessions/${session.id}/carry-over`)
      .set(cashier.headers(branchId));
    expect(errorOf(denied).code).toBe('PERMISSION_DENIED');
    const carried = await test.http
      .post(`/cash-sessions/${session.id}/carry-over`)
      .set(manager.headers(branchId))
      .expect(200);
    expect(apiSuccessSchema(carryOverResultSchema).parse(carried.body).data.orderIds).toEqual([
      unpaid.id,
    ]);

    const short = await close(session.id, { counts: [{ denomination: 500_000, quantity: 1 }] });
    expect(errorOf(short)).toMatchObject({
      code: 'CASH_DIFFERENCE_NOTE_REQUIRED',
      params: { difference: -50_000 },
    });
    const closed = await close(session.id, {
      counts: [
        { denomination: 500_000, quantity: 1 },
        { denomination: 50_000, quantity: 1 },
      ],
    });
    expect(closed.status).toBe(200);
    const report = reportBody.parse(closed.body).data;
    // Blind count: the cashier does not see the expected cash.
    expect(report.session).toMatchObject({
      status: 'pending_approval',
      countedAmount: 550_000,
      expectedAmount: null,
    });

    const approved = await test.http
      .post(`/cash-sessions/${session.id}/approve`)
      .set(manager.headers(branchId))
      .send({ note: 'Khớp' })
      .expect(200);
    expect(reportBody.parse(approved.body).data.session).toMatchObject({
      status: 'approved',
      expectedAmount: 550_000,
      difference: 0,
    });

    // Admin BH3 list (M3-28): names, the device and the revenue of each session.
    const list = await test.http
      .get('/cash-sessions?status=approved')
      .set(manager.headers(branchId))
      .expect(200);
    const [row] = apiSuccessSchema(cashSessionListItemSchema.array()).parse(list.body).data;
    expect(row).toMatchObject({
      id: session.id,
      deviceCode: expect.any(String),
      openedByName: expect.any(String),
      approvedByName: expect.any(String),
      revenue: 45_000,
    });

    const next = await openDrawer(550_000);
    expect(next.unpaidOrders).toBe(1);
  });

  it('waits in syncing until the device has sent every command of the session', async () => {
    const { session } = await openDrawer(0);
    const closed = await close(session.id, { countedAmount: 0, lastSeq: 5 });
    expect(reportBody.parse(closed.body).data.session.status).toBe('syncing');
    const early = await test.http
      .post(`/cash-sessions/${session.id}/approve`)
      .set(manager.headers(branchId))
      .send({});
    expect(errorOf(early)).toMatchObject({
      code: 'CASH_SESSION_NOT_APPROVABLE',
      params: { status: 'syncing' },
    });
    await test.db
      .insert(deviceSyncStates)
      .values({ deviceId: device.id, branchId, contiguousSeq: 5 });
    await test.db.transaction((tx) =>
      test.app.get(CashSessionsService).promoteSynced(tx, device.id, 5),
    );
    await test.http
      .post(`/cash-sessions/${session.id}/approve`)
      .set(manager.headers(branchId))
      .send({})
      .expect(200);
  });
});
