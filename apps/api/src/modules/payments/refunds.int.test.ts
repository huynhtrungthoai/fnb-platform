import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  APPROVAL_HEADER,
  apiErrorSchema,
  apiSuccessSchema,
  approvalSchema,
  cashSessionListItemSchema,
  cashSessionReportSchema,
  orderSchema,
  refundSchema,
  syncPushResultSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createAccount, createBranch, openSession, roleIdOf } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { cashEntries, cashSessions } from '../cash/schema.js';
import { RbacService } from '../rbac/rbac.service.js';
import { roles } from '../rbac/schema.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { syncCommands } from '../sync/schema.js';
import { refunds as refundRows } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { CreateRefundInput, Order } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-11: full and partial refunds (POS-23, PAY-20, 22). */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let managerId: string;
let drawer: { sessionId: string; accountId: string };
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
  drawer = await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
  counter = 0;
});

const orderBody = apiSuccessSchema(orderSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

async function paidOrder(quantity = 2, pay = true): Promise<Order> {
  counter += 1;
  const id = uuidv7();
  await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id,
      invoiceNumber: invoiceNumber(device.code, counter),
      orderType: 'takeaway',
      lines: [hotdogLine(menu, quantity)],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 45_000 * quantity,
    })
    .expect(201);
  const response = pay
    ? await test.http
        .post(`/orders/${id}/payments`)
        .set(cashier.headers(branchId))
        .send({ id: uuidv7(), method: 'cash', amount: 45_000 * quantity })
        .expect(201)
    : await test.http.get(`/orders/${id}`).set(cashier.headers(branchId)).expect(200);
  return orderBody.parse(response.body).data;
}

function refund(
  order: Order,
  body: Partial<CreateRefundInput>,
  headers = manager.headers(branchId),
) {
  return test.http
    .post(`/orders/${order.id}/refunds`)
    .set(headers)
    .send({ id: uuidv7(), items: null, reason: 'Món không đạt', ...body });
}

describe('POST /orders/:id/refunds', () => {
  it('gives part back, then the rest, from the drawer', async () => {
    const order = await paidOrder();
    const itemId = order.lines[0]?.id ?? '';
    const partial = await refund(order, { items: [{ itemId, quantity: 1 }], returnToStock: true });
    expect(partial.status, JSON.stringify(partial.body)).toBe(201);
    expect(orderBody.parse(partial.body).data).toMatchObject({
      paymentStatus: 'partially_refunded',
      refundedAmount: 45_000,
      lines: [{ refundedQuantity: 1, refundedAmount: 45_000, status: 'sent' }],
    });

    const full = await refund(order, {});
    expect(orderBody.parse(full.body).data).toMatchObject({
      paymentStatus: 'refunded',
      refundedAmount: 90_000,
      // Given back in full before it was served: the kitchen stops on it.
      lines: [{ refundedQuantity: 2, status: 'voided' }],
    });
    const list = await test.http
      .get(`/orders/${order.id}/refunds`)
      .set(cashier.headers(branchId))
      .expect(200);
    const refunds = apiSuccessSchema(refundSchema.array()).parse(list.body).data;
    expect(refunds.map((row) => [row.amount, row.isFull, row.items.length])).toEqual([
      [45_000, false, 1],
      [45_000, true, 1],
    ]);
    // M3-41: refunds are numbered per branch; online ones have no provisional code.
    expect(refunds.map((row) => [row.code, row.provisionalCode])).toEqual([
      ['HT-Q1-0001', null],
      ['HT-Q1-0002', null],
    ]);
    const lines = await test.db
      .select({ kind: cashEntries.kind, amount: cashEntries.amount })
      .from(cashEntries)
      .where(eq(cashEntries.cashAccountId, drawer.accountId));
    expect(lines).toEqual([
      { kind: 'sale', amount: 90_000 },
      { kind: 'refund', amount: -45_000 },
      { kind: 'refund', amount: -45_000 },
    ]);
  });

  it('refuses what cannot be given back', async () => {
    const unpaid = await paidOrder(1, false);
    expect(errorOf(await refund(unpaid, {})).code).toBe('NOTHING_TO_REFUND');
    const order = await paidOrder();
    const tooMany = await refund(order, {
      items: [{ itemId: order.lines[0]?.id ?? '', quantity: 3 }],
    });
    expect(errorOf(tooMany).code).toBe('REFUND_QUANTITY_INVALID');
  });

  it('needs the permission or an approval from a holder', async () => {
    const order = await paidOrder();
    const denied = await refund(order, {}, cashier.headers(branchId));
    expect(errorOf(denied).code).toBe('PERMISSION_DENIED');
    const approval = await test.http
      .post('/approvals')
      .set(cashier.headers(branchId))
      .send({
        permission: 'order.refund',
        approverUserId: managerId,
        pin: '135790',
        reason: 'Lỗi món',
      })
      .expect(201);
    const token = apiSuccessSchema(approvalSchema).parse(approval.body).data.token;
    const response = await refund(
      order,
      {},
      { ...cashier.headers(branchId), [APPROVAL_HEADER]: token },
    );
    expect(response.status).toBe(201);
    expect(
      apiSuccessSchema(refundSchema.array()).parse(
        (await test.http.get(`/orders/${order.id}/refunds`).set(cashier.headers(branchId))).body,
      ).data[0]?.approvedBy,
    ).toBe(managerId);
  });

  it('caps what one order gets back at the group limit', async () => {
    const roleId = await roleIdOf(test, 'manager');
    await test.db
      .update(roles)
      .set({ limits: { maxDiscountPercent: 100, maxPayOutAmount: null, maxRefundAmount: 50_000 } })
      .where(eq(roles.id, roleId));
    await test.app.get(RbacService).invalidateUsers([managerId]);
    const order = await paidOrder();
    const response = await refund(order, {});
    expect(response.status).toBe(403);
    expect(errorOf(response)).toMatchObject({ code: 'LIMIT_EXCEEDED', params: { limit: 50_000 } });
  });
});

describe('refund from another device of the branch (M3-42, D-60)', () => {
  it('takes the cash from the refunding device and its open session', async () => {
    const order = await paidOrder();
    const other = await createDevice(test, branchId, 'Q1-P02');
    const otherManager = await openSession(test, managerId, { deviceId: other.id });
    const otherDrawer = await openCashSession(test, {
      branchId,
      deviceId: other.id,
      userId: managerId,
    });
    const refundId = uuidv7();
    const response = await test.http
      .post('/sync/push')
      .set(otherManager.headers(branchId))
      .send({
        commands: [
          {
            id: uuidv7(),
            seq: 1,
            type: 'order.refund',
            aggregateId: order.id,
            occurredAt: new Date().toISOString(),
            catalogVersion: null,
            calcVersion: null,
            payload: {
              id: refundId,
              method: 'cash',
              items: null,
              reason: 'Khách đổi ý',
              reasonId: null,
              returnToStock: false,
              cashSessionId: otherDrawer.sessionId,
              actorUserId: managerId,
              approval: null,
            },
          },
        ],
      });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const result = apiSuccessSchema(syncPushResultSchema).parse(response.body).data;
    expect(result.results.map((row) => [row.outcome, row.errorCode, row.documentCode])).toEqual([
      ['accepted', null, 'HT-Q1-0001'],
    ]);
    const [stored] = await test.db.select().from(refundRows).where(eq(refundRows.id, refundId));
    expect(stored).toMatchObject({
      orderId: order.id,
      deviceId: other.id,
      cashSessionId: otherDrawer.sessionId,
      amount: 90_000,
      provisionalCode: 'HT-Q1-P02-0001',
    });
    // The order was taken on the first device; the refund leaves the second device's drawer.
    expect(order.deviceId).toBe(device.id);
    const drawerLines = async (accountId: string) =>
      test.db
        .select({ kind: cashEntries.kind, amount: cashEntries.amount })
        .from(cashEntries)
        .where(eq(cashEntries.cashAccountId, accountId));
    expect(await drawerLines(otherDrawer.accountId)).toEqual([{ kind: 'refund', amount: -90_000 }]);
    expect(await drawerLines(drawer.accountId)).toEqual([{ kind: 'sale', amount: 90_000 }]);
    const after = await test.http
      .get(`/orders/${order.id}`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(orderBody.parse(after.body).data).toMatchObject({
      paymentStatus: 'refunded',
      refundedAmount: 90_000,
    });
  });
});

describe('refund above what is left (D-62)', () => {
  /** Pushes one `order.refund` command from a device session. */
  async function pushRefund(
    session: TestSession,
    order: Order,
    payload: Record<string, unknown>,
    seq = 1,
    commandId = uuidv7(),
  ) {
    const response = await test.http
      .post('/sync/push')
      .set(session.headers(branchId))
      .send({
        commands: [
          {
            id: commandId,
            seq,
            type: 'order.refund',
            aggregateId: order.id,
            occurredAt: new Date().toISOString(),
            catalogVersion: null,
            calcVersion: null,
            payload: {
              method: 'cash',
              reason: 'Khách đổi ý',
              reasonId: null,
              returnToStock: false,
              actorUserId: managerId,
              approval: null,
              ...payload,
            },
          },
        ],
      });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const [result] = apiSuccessSchema(syncPushResultSchema).parse(response.body).data.results;
    return result;
  }

  /** The order, refunded in full from a second device of the branch first. */
  async function refundedElsewhere(): Promise<Order> {
    const order = await paidOrder();
    const other = await createDevice(test, branchId, 'Q1-P02');
    const otherManager = await openSession(test, managerId, { deviceId: other.id });
    const otherDrawer = await openCashSession(test, {
      branchId,
      deviceId: other.id,
      userId: managerId,
    });
    const result = await pushRefund(otherManager, order, {
      id: uuidv7(),
      items: null,
      amount: 90_000,
      cashSessionId: otherDrawer.sessionId,
      isOnline: true,
    });
    expect(result?.outcome).toBe('accepted');
    return order;
  }

  const drawerLines = () =>
    test.db
      .select({ kind: cashEntries.kind, amount: cashEntries.amount })
      .from(cashEntries)
      .where(eq(cashEntries.cashAccountId, drawer.accountId));

  it('refuses an online command above what is left and writes nothing', async () => {
    const order = await refundedElsewhere();
    const refundId = uuidv7();
    const result = await pushRefund(manager, order, {
      id: refundId,
      items: [{ itemId: order.lines[0]?.id ?? '', quantity: 1 }],
      amount: 45_000,
      cashSessionId: drawer.sessionId,
      isOnline: true,
    });
    expect(result).toMatchObject({
      outcome: 'rejected',
      errorCode: 'REFUND_QUANTITY_INVALID',
      documentCode: null,
    });
    expect(await test.db.select().from(refundRows).where(eq(refundRows.id, refundId))).toEqual([]);
    expect(await drawerLines()).toEqual([{ kind: 'sale', amount: 90_000 }]);
    // A direct request is online too.
    const direct = await refund(order, {});
    expect(direct.status).toBe(409);
    expect(errorOf(direct).code).toBe('NOTHING_TO_REFUND');
  });

  it('records an offline command above what is left at the cash given, and flags it', async () => {
    const order = await refundedElsewhere();
    const refundId = uuidv7();
    const result = await pushRefund(manager, order, {
      id: refundId,
      items: [{ itemId: order.lines[0]?.id ?? '', quantity: 1 }],
      amount: 45_000,
      cashSessionId: drawer.sessionId,
    });
    expect(result?.outcome).toBe('flagged');
    expect(result?.documentCode).toBe('HT-Q1-0002');
    const [stored] = await test.db.select().from(refundRows).where(eq(refundRows.id, refundId));
    expect(stored).toMatchObject({ amount: 45_000, isOffline: true, deviceId: device.id });
    // The cash left this drawer: the drawer's book matches it.
    expect(await drawerLines()).toEqual([
      { kind: 'sale', amount: 90_000 },
      { kind: 'refund', amount: -45_000 },
    ]);
    const after = await test.http
      .get(`/orders/${order.id}`)
      .set(cashier.headers(branchId))
      .expect(200);
    const data = orderBody.parse(after.body).data;
    // Never more refunded than paid; the flag shows on the Admin order detail.
    expect(data.refundedAmount).toBe(90_000);
    expect(data.flags).toContain('REFUND_EXCEEDS_PAID');
  });

  it('records a rejected online refund once its cash was given after a lost answer (D-65)', async () => {
    const order = await refundedElsewhere();
    const refundId = uuidv7();
    const commandId = uuidv7();
    const refund = {
      id: refundId,
      items: [{ itemId: order.lines[0]?.id ?? '', quantity: 1 }],
      amount: 45_000,
      cashSessionId: drawer.sessionId,
    };
    // The server rejects the online copy; the answer never reaches the device.
    const first = await pushRefund(manager, order, { ...refund, isOnline: true }, 1, commandId);
    expect(first?.outcome).toBe('rejected');
    // The device gave the cash and sends the command again, offline, saying so.
    const handedOut = { ...refund, isOnline: false, cashHandedOut: true };
    const second = await pushRefund(manager, order, handedOut, 1, commandId);
    expect(second).toMatchObject({ outcome: 'flagged', documentCode: 'HT-Q1-0002' });
    const [command] = await test.db
      .select()
      .from(syncCommands)
      .where(eq(syncCommands.id, commandId));
    expect(command?.outcome).toBe('flagged');
    expect(command?.flags).toEqual(
      expect.arrayContaining(['REFUND_AFTER_REJECT', 'REFUND_EXCEEDS_PAID']),
    );
    expect(command?.payload).toMatchObject({ cashHandedOut: true });
    // Sent again: answered from the log, recorded once.
    const third = await pushRefund(manager, order, handedOut, 1, commandId);
    expect(third).toMatchObject({ outcome: 'flagged', documentCode: 'HT-Q1-0002' });
    const stored = await test.db.select().from(refundRows).where(eq(refundRows.id, refundId));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ amount: 45_000, isOffline: true });
    // The drawer's book matches the cash that left it, once.
    expect(await drawerLines()).toEqual([
      { kind: 'sale', amount: 90_000 },
      { kind: 'refund', amount: -45_000 },
    ]);
    const after = await test.http
      .get(`/orders/${order.id}`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(orderBody.parse(after.body).data.flags).toContain('REFUND_AFTER_REJECT');
  });

  it('keeps a rejection when the command comes back without the cash given', async () => {
    const order = await refundedElsewhere();
    const commandId = uuidv7();
    const refund = {
      id: uuidv7(),
      items: null,
      amount: 90_000,
      cashSessionId: drawer.sessionId,
      isOnline: true,
    };
    expect((await pushRefund(manager, order, refund, 1, commandId))?.outcome).toBe('rejected');
    const again = await pushRefund(manager, order, { ...refund, isOnline: false }, 1, commandId);
    expect(again?.outcome).toBe('rejected');
    expect(await drawerLines()).toEqual([{ kind: 'sale', amount: 90_000 }]);
  });

  it('still accepts an online command within what is left', async () => {
    const order = await paidOrder();
    const result = await pushRefund(manager, order, {
      id: uuidv7(),
      items: [{ itemId: order.lines[0]?.id ?? '', quantity: 1 }],
      amount: 45_000,
      cashSessionId: drawer.sessionId,
      isOnline: true,
    });
    expect(result).toMatchObject({
      outcome: 'accepted',
      errorCode: null,
      documentCode: 'HT-Q1-0001',
    });
    expect(await drawerLines()).toEqual([
      { kind: 'sale', amount: 90_000 },
      { kind: 'refund', amount: -45_000 },
    ]);
  });
});

describe('alerts about flagged refunds (D-66)', () => {
  const sent: { userIds: readonly string[]; name: string; payload: unknown }[] = [];

  beforeAll(() => {
    const gateway = test.app.get(RealtimeGateway);
    const original = gateway.emitToUsers.bind(gateway);
    gateway.emitToUsers = (userIds, name, payload) => {
      sent.push({ userIds, name, payload });
      original(userIds, name, payload);
    };
  });

  beforeEach(() => {
    sent.length = 0;
  });

  /** An order refunded in full, then refunded again offline on this device: a flagged refund. */
  async function flaggedRefund(): Promise<{ order: Order; refundId: string }> {
    const order = await paidOrder();
    const full = await refund(order, {});
    expect(full.status).toBe(201);
    sent.length = 0;
    const refundId = uuidv7();
    const commandId = uuidv7();
    const payload = {
      method: 'cash',
      reason: 'Khách đổi ý',
      reasonId: null,
      returnToStock: false,
      actorUserId: managerId,
      approval: null,
      id: refundId,
      items: [{ itemId: order.lines[0]?.id ?? '', quantity: 1 }],
      amount: 45_000,
      cashSessionId: drawer.sessionId,
    };
    const push = (body: Record<string, unknown>) =>
      test.http
        .post('/sync/push')
        .set(manager.headers(branchId))
        .send({
          commands: [
            {
              id: commandId,
              seq: 1,
              type: 'order.refund',
              aggregateId: order.id,
              occurredAt: new Date().toISOString(),
              catalogVersion: null,
              calcVersion: null,
              payload: body,
            },
          ],
        })
        .expect(200);
    // Rejected online, then sent again once the cash was given (D-65).
    await push({ ...payload, isOnline: true });
    expect(sent).toEqual([]);
    await push({ ...payload, isOnline: false, cashHandedOut: true });
    return { order, refundId };
  }

  it('tells the holders of cash.approve_session of the branch, not the cashier', async () => {
    const { order, refundId } = await flaggedRefund();
    expect(sent).toHaveLength(1);
    const [event] = sent;
    expect(event?.name).toBe('refund.flagged');
    expect(event?.userIds).toContain(managerId);
    expect(event?.userIds).not.toContain(cashier.userId);
    expect(event?.payload).toMatchObject({
      id: refundId,
      code: 'HT-Q1-0002',
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      amount: 45_000,
      cashSessionId: drawer.sessionId,
      branchId,
      flags: expect.arrayContaining(['REFUND_AFTER_REJECT']),
    });
    const [stored] = await test.db.select().from(refundRows).where(eq(refundRows.id, refundId));
    expect(stored?.flags).toEqual(expect.arrayContaining(['REFUND_AFTER_REJECT']));
  });

  it('lists the flagged refunds of the session and needs a note to approve it', async () => {
    await flaggedRefund();
    await test.db
      .update(cashSessions)
      .set({ status: 'pending_approval', closedAt: new Date(), closedBy: managerId })
      .where(eq(cashSessions.id, drawer.sessionId));
    const report = await test.http
      .get(`/cash-sessions/${drawer.sessionId}`)
      .set(manager.headers(branchId))
      .expect(200);
    expect(
      apiSuccessSchema(cashSessionReportSchema).parse(report.body).data.flaggedRefunds,
    ).toEqual([expect.objectContaining({ code: 'HT-Q1-0002', amount: 45_000 })]);
    const list = await test.http
      .get('/cash-sessions?status=pending_approval')
      .set(manager.headers(branchId))
      .expect(200);
    expect(
      apiSuccessSchema(cashSessionListItemSchema.array()).parse(list.body).data[0]
        ?.flaggedRefundCount,
    ).toBe(1);
    const bare = await test.http
      .post(`/cash-sessions/${drawer.sessionId}/approve`)
      .set(manager.headers(branchId))
      .send({});
    expect(bare.status).toBe(400);
    expect(errorOf(bare)).toMatchObject({
      code: 'CASH_FLAGGED_REFUNDS_NOTE_REQUIRED',
      params: { codes: ['HT-Q1-0002'] },
    });
    await test.http
      .post(`/cash-sessions/${drawer.sessionId}/approve`)
      .set(manager.headers(branchId))
      .send({ note: 'Đã kiểm tra với thu ngân' })
      .expect(200);
  });
});
