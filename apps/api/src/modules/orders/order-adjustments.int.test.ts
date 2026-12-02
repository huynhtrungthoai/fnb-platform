import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  APPROVAL_HEADER,
  apiErrorSchema,
  apiSuccessSchema,
  approvalSchema,
  orderReasonSchema,
  orderSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { seedOrderReasons } from '../../db/seed-order-reasons.js';
import { createAccount, createBranch, openSession } from '../../test/auth-helpers.js';
import {
  createDevice,
  hotdogLine,
  invoiceNumber,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { auditLogs } from '../audit/schema.js';
import { OrderAdjustmentsService } from './order-adjustments.service.js';
import { orderEvents, orderItems, orders } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Order } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-09: discounts, voids, reasons and limits per permission group (POS-10, 11, 20 → 24). */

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

const orderBody = apiSuccessSchema(orderSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

async function newOrder(quantity = 2): Promise<Order> {
  counter += 1;
  const response = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id: uuidv7(),
      invoiceNumber: invoiceNumber(device.code, counter),
      orderType: 'takeaway',
      lines: [hotdogLine(menu, quantity)],
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: 45_000 * quantity,
    })
    .expect(201);
  return orderBody.parse(response.body).data;
}

function lineId(order: Order): string {
  return order.lines[0]?.id ?? '';
}

async function approval(permission: string): Promise<string> {
  const response = await test.http
    .post('/approvals')
    .set(cashier.headers(branchId))
    .send({ permission, approverUserId: managerId, pin: '135790', reason: 'Khách quen' })
    .expect(201);
  return apiSuccessSchema(approvalSchema).parse(response.body).data.token;
}

describe('discounts', () => {
  it('lets a cashier discount within the limit of the group', async () => {
    const order = await newOrder();
    const response = await test.http
      .put(`/orders/${order.id}/items/${lineId(order)}/discount`)
      .set(cashier.headers(branchId))
      .send({ discount: { kind: 'percent', percent: 10 }, reason: 'Khách quen' })
      .expect(200);
    const updated = orderBody.parse(response.body).data;
    expect(updated.total).toBe(81_000);
    expect(updated.lines[0]).toMatchObject({ itemDiscount: 9_000, discountReason: 'Khách quen' });
    const [audit] = await test.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'order.discount_item'));
    expect(audit).toMatchObject({ entityId: order.id, actorUserId: cashier.userId });
  });

  it('asks for an approval above the limit, then records the approver', async () => {
    const order = await newOrder();
    const path = `/orders/${order.id}/items/${lineId(order)}/discount`;
    // 10,000 off 90,000 is above 10%: the limit counts an amount as a share of the line.
    const body = { discount: { kind: 'amount', amount: 10_000 }, reason: 'Khách quen' };
    const refused = await test.http.put(path).set(cashier.headers(branchId)).send(body);
    expect(refused.status).toBe(403);
    expect(errorOf(refused)).toMatchObject({
      code: 'LIMIT_EXCEEDED',
      params: { requiredPermission: 'order.discount_item', limit: 10 },
    });

    const token = await approval('order.discount_item');
    const response = await test.http
      .put(path)
      .set({ ...cashier.headers(branchId), [APPROVAL_HEADER]: token })
      .send(body)
      .expect(200);
    expect(orderBody.parse(response.body).data.total).toBe(80_000);
    const [event] = await test.db
      .select()
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, order.id), eq(orderEvents.type, 'discount_item')));
    expect(event).toMatchObject({ approverUserId: managerId, actorUserId: cashier.userId });
  });

  it('discounts the whole order and removes it again', async () => {
    const order = await newOrder();
    const path = `/orders/${order.id}/discount`;
    const discounted = await test.http
      .put(path)
      .set(manager.headers(branchId))
      .send({
        discount: { kind: 'percent', percent: 50 },
        reason: 'Khai trương',
        clientTotal: 45_000,
      })
      .expect(200);
    expect(orderBody.parse(discounted.body).data).toMatchObject({
      total: 45_000,
      orderDiscountAmount: 45_000,
      orderDiscountReason: 'Khai trương',
    });
    const removed = await test.http
      .put(path)
      .set(cashier.headers(branchId))
      .send({ discount: null })
      .expect(200);
    expect(orderBody.parse(removed.body).data).toMatchObject({
      total: 90_000,
      orderDiscount: null,
      orderDiscountReason: null,
    });
  });

  it('needs a reason and the permission', async () => {
    const order = await newOrder();
    const path = `/orders/${order.id}/discount`;
    const noReason = await test.http
      .put(path)
      .set(cashier.headers(branchId))
      .send({ discount: { kind: 'percent', percent: 5 } });
    expect(errorOf(noReason).code).toBe('VALIDATION_FAILED');
    const staff = await signInOnDevice(test, 'staff', branchId, device.id);
    const denied = await test.http
      .put(path)
      .set(staff.headers(branchId))
      .send({ discount: { kind: 'percent', percent: 5 }, reason: 'x' });
    expect(errorOf(denied).code).toBe('PERMISSION_DENIED');
  });
});

describe('voids', () => {
  it('voids a line sent to the kitchen on an unpaid order, with the permission', async () => {
    const order = await newOrder();
    const item = lineId(order);
    const path = `/orders/${order.id}/items/${item}/void`;
    const pending = await test.http
      .post(path)
      .set(manager.headers(branchId))
      .send({ reason: 'Hết nguyên liệu' });
    expect(errorOf(pending).code).toBe('ITEM_NOT_VOIDABLE');

    // Pay-later service (EXT-47) sends unpaid orders to the kitchen; set it up by hand.
    await test.db.update(orders).set({ status: 'sent' }).where(eq(orders.id, order.id));
    await test.db.update(orderItems).set({ status: 'sent' }).where(eq(orderItems.id, item));
    const denied = await test.http
      .post(path)
      .set(cashier.headers(branchId))
      .send({ reason: 'Hết nguyên liệu' });
    expect(errorOf(denied).code).toBe('PERMISSION_DENIED');
    const response = await test.http
      .post(path)
      .set(manager.headers(branchId))
      .send({ reason: 'Hết nguyên liệu' })
      .expect(200);
    const updated = orderBody.parse(response.body).data;
    expect(updated.total).toBe(0);
    expect(updated.lines[0]).toMatchObject({ status: 'voided', voidReason: 'Hết nguyên liệu' });
  });

  it('refuses to void a paid order: it is refunded instead', async () => {
    const order = await newOrder();
    await test.db
      .update(orders)
      .set({ paymentStatus: 'paid', paidAmount: 90_000 })
      .where(eq(orders.id, order.id));
    const response = await test.http
      .post(`/orders/${order.id}/void`)
      .set(manager.headers(branchId))
      .send({ reason: 'Khách đổi ý' });
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('ORDER_PAID');
  });

  it('voids an unpaid order with a reason', async () => {
    const order = await newOrder();
    const denied = await test.http
      .post(`/orders/${order.id}/void`)
      .set(cashier.headers(branchId))
      .send({ reason: 'Khách đổi ý' });
    expect(errorOf(denied).code).toBe('PERMISSION_DENIED');
    const response = await test.http
      .post(`/orders/${order.id}/void`)
      .set(manager.headers(branchId))
      .send({ reason: 'Khách đổi ý' })
      .expect(200);
    expect(orderBody.parse(response.body).data).toMatchObject({
      status: 'voided',
      voidReason: 'Khách đổi ý',
    });
  });

  it('lets the cashier throw a draft away without a permission', async () => {
    const order = await newOrder();
    const response = await test.http
      .post(`/orders/${order.id}/discard`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(orderBody.parse(response.body).data.status).toBe('voided');
    const again = await test.http
      .post(`/orders/${order.id}/discard`)
      .set(cashier.headers(branchId));
    expect(errorOf(again).code).toBe('ORDER_NOT_EDITABLE');
  });
});

describe('reasons', () => {
  it('lists the default reasons of a kind', async () => {
    await seedOrderReasons(test.db);
    await seedOrderReasons(test.db);
    const response = await test.http
      .get('/order-reasons?kind=void')
      .set(cashier.headers(branchId))
      .expect(200);
    const reasons = apiSuccessSchema(orderReasonSchema.array()).parse(response.body).data;
    expect(reasons.map((reason) => reason.name.vi)).toEqual([
      'Khách đổi ý',
      'Nhập nhầm món',
      'Hết nguyên liệu',
    ]);
  });
});

describe('offline', () => {
  function offline(extra: Partial<CommandContext> = {}): CommandContext {
    return {
      mode: 'offline',
      branchId,
      deviceId: device.id,
      actorUserId: cashier.userId,
      occurredAt: new Date(),
      receivedAt: new Date(),
      flags: [],
      ...extra,
    };
  }

  it('applies a discount above the limit and flags it, unless a holder approved it', async () => {
    const service = test.app.get(OrderAdjustmentsService);
    const input = {
      discount: { kind: 'percent' as const, percent: 30 },
      reason: 'Khách quen',
      reasonId: null,
      clientTotal: undefined,
    };
    const first = await newOrder();
    const flagged = await service.discountOrder(offline(), first.id, input);
    expect(flagged).toMatchObject({ total: 63_000, flags: ['OFFLINE_PERMISSION_VIOLATION'] });

    const second = await newOrder();
    const approved = await service.discountOrder(
      offline({ offlineApproval: { approverUserId: managerId, reason: 'Khách quen' } }),
      second.id,
      input,
    );
    expect(approved).toMatchObject({ total: 63_000, flags: [] });
  });
});
