import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  kitchenStationSchema,
  kitchenTicketSchema,
  orderSchema,
  syncPushResultSchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { KitchenStation, KitchenTicket, Order, SyncCommand } from '@fnb/contract';

/** M4-08: paid orders go to the kitchen split per station; refunds make void tickets. */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let manager: TestSession;
let hot: KitchenStation;
let bar: KitchenStation;
let counter = 0;
let events: { name: string; payload: unknown }[] = [];

const orderBody = apiSuccessSchema(orderSchema);
const ticketsBody = apiSuccessSchema(kitchenTicketSchema.array());

beforeAll(async () => {
  test = await createTestApp();
  const gateway = test.app.get(RealtimeGateway);
  const original = gateway.emitToBranch.bind(gateway);
  gateway.emitToBranch = (branch, name, payload) => {
    events.push({ name, payload });
    original(branch, name, payload);
  };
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
  manager = await signInOnDevice(test, 'manager', branchId, device.id);
  await openCashSession(test, { branchId, deviceId: device.id, userId: cashier.userId });
  const admin = await signInAs(test, 'manager', branchId);
  const station = async (vi: string) =>
    apiSuccessSchema(kitchenStationSchema).parse(
      (
        await test.http
          .post('/kitchen/stations')
          .set(admin.headers(branchId))
          .send({ name: { vi } })
          .expect(201)
      ).body,
    ).data;
  hot = await station('Bếp nóng');
  bar = await station('Bar');
  await test.http
    .put('/kitchen/routes')
    .set(admin.headers(branchId))
    .send({
      routes: [
        { stationId: hot.id, categoryId: null, productId: menu.hotdog.id },
        { stationId: bar.id, categoryId: null, productId: menu.coffee.id },
      ],
    })
    .expect(200);
  counter = 0;
  events = [];
});

async function newOrder(lines = [hotdogLine(menu, 2), coffeeLine(menu)]): Promise<Order> {
  counter += 1;
  const response = await test.http
    .post('/orders')
    .set(cashier.headers(branchId))
    .send({
      id: uuidv7(),
      invoiceNumber: invoiceNumber(device.code, counter),
      orderType: 'takeaway',
      lines,
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      // No discount, service charge or VAT at the test branch.
      clientTotal: lines.reduce(
        (sum, line) =>
          sum +
          (line.unitPrice +
            line.modifiers.reduce((add, item) => add + item.priceDelta * item.quantity, 0)) *
            line.quantity,
        0,
      ),
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return orderBody.parse(response.body).data;
}

async function pay(order: Order, extra: Record<string, unknown> = {}): Promise<Order> {
  const response = await test.http
    .post(`/orders/${order.id}/payments`)
    .set(cashier.headers(branchId))
    .send({ id: uuidv7(), method: 'cash', amount: order.total, ...extra });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return orderBody.parse(response.body).data;
}

async function tickets(query: string): Promise<KitchenTicket[]> {
  const response = await test.http
    .get(`/kitchen/tickets?${query}`)
    .set(cashier.headers(branchId))
    .expect(200);
  return ticketsBody.parse(response.body).data;
}

describe('sending paid orders to the kitchen (KDS-10, 12, 13)', () => {
  it('splits a paid order per station once it is paid in full', async () => {
    const order = await newOrder();
    const half = await test.http
      .post(`/orders/${order.id}/payments`)
      .set(cashier.headers(branchId))
      .send({ id: uuidv7(), method: 'card', amount: 50_000 })
      .expect(201);
    expect(orderBody.parse(half.body).data.status).toBe('draft');
    expect(await tickets(`orderId=${order.id}&state=all`)).toEqual([]);

    const paid = await pay(order, { amount: order.total - 50_000 });
    const sent = await tickets(`orderId=${order.id}`);
    expect(sent.map((ticket) => ticket.stationId)).toEqual([hot.id, bar.id]);
    expect(sent[0]).toMatchObject({
      kind: 'order',
      status: 'waiting',
      priority: 'normal',
      queueNumber: paid.queueNumber,
      orderType: 'takeaway',
      items: [{ name: menu.hotdog.name, quantity: 2, status: 'waiting', cancelledQuantity: 0 }],
    });
    expect(sent[1]?.items[0]).toMatchObject({
      variantName: { vi: 'L' },
      modifiers: [{ name: { vi: 'Thêm shot' }, quantity: 1 }],
    });
    expect(events.filter((event) => event.name === 'ticket.created')).toHaveLength(2);

    // The board of one station only shows its own tickets.
    expect((await tickets(`stationId=${bar.id}`)).map((ticket) => ticket.id)).toEqual([
      sent[1]?.id,
    ]);
  });

  it('keeps the split and ticket ids the paying POS printed, and ignores a split it cannot use', async () => {
    const order = await newOrder();
    const [hotdog, coffee] = order.lines;
    const ticketId = uuidv7();
    await pay(order, {
      kitchenTickets: [{ id: ticketId, stationId: hot.id, itemIds: [hotdog?.id, coffee?.id] }],
    });
    const [only] = await tickets(`orderId=${order.id}`);
    expect(only?.id).toBe(ticketId);
    expect(only?.items).toHaveLength(2);

    const other = await newOrder();
    await pay(other, {
      kitchenTickets: [{ id: uuidv7(), stationId: uuidv7(), itemIds: [other.lines[0]?.id] }],
    });
    expect((await tickets(`orderId=${other.id}`)).map((ticket) => ticket.stationId)).toEqual([
      hot.id,
      bar.id,
    ]);
  });

  it('sends nothing for products routed nowhere', async () => {
    await test.http
      .put('/kitchen/routes')
      .set((await signInAs(test, 'manager', branchId)).headers(branchId))
      .send({ routes: [{ stationId: hot.id, categoryId: null, productId: menu.hotdog.id }] })
      .expect(200);
    const order = await newOrder([coffeeLine(menu)]);
    const paid = await pay(order);
    expect(paid.status).toBe('sent');
    expect(await tickets(`orderId=${order.id}&state=all`)).toEqual([]);
  });

  it('cancels unfinished lines taken back by a refund and makes a void ticket', async () => {
    const order = await newOrder();
    await pay(order);
    const [hotdog] = order.lines;
    const response = await test.http
      .post(`/orders/${order.id}/refunds`)
      .set(manager.headers(branchId))
      .send({ id: uuidv7(), items: [{ itemId: hotdog?.id, quantity: 1 }], reason: 'Khách đổi ý' });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const all = await tickets(`orderId=${order.id}&state=all`);
    const original = all.find((ticket) => ticket.kind === 'order' && ticket.stationId === hot.id);
    const voided = all.find((ticket) => ticket.kind === 'void');
    expect(original?.items[0]).toMatchObject({
      quantity: 2,
      cancelledQuantity: 1,
      status: 'waiting',
    });
    expect(voided).toMatchObject({
      stationId: hot.id,
      voidsTicketId: original?.id,
      status: 'done',
      items: [{ quantity: 1, cancelledQuantity: 1, status: 'cancelled' }],
    });

    // Giving back the rest cancels the whole line, and the ticket with it.
    await test.http
      .post(`/orders/${order.id}/refunds`)
      .set(manager.headers(branchId))
      .send({ id: uuidv7(), items: [{ itemId: hotdog?.id, quantity: 1 }], reason: 'Khách đổi ý' })
      .expect(201);
    const after = await tickets(`orderId=${order.id}&state=all`);
    expect(after.find((ticket) => ticket.id === original?.id)?.status).toBe('cancelled');
    expect(after.filter((ticket) => ticket.kind === 'void')).toHaveLength(2);
    expect((await tickets(`orderId=${order.id}`)).map((ticket) => ticket.stationId)).toEqual([
      bar.id,
    ]);
  });

  it('rushes or holds the open tickets of an order', async () => {
    const order = await newOrder();
    await pay(order);
    const response = await test.http
      .post(`/kitchen/orders/${order.id}/priority`)
      .set(cashier.headers(branchId))
      .send({ priority: 'rush' })
      .expect(200);
    expect(ticketsBody.parse(response.body).data.map((ticket) => ticket.priority)).toEqual([
      'rush',
      'rush',
    ]);
    await test.http
      .post(`/kitchen/orders/${uuidv7()}/priority`)
      .set(cashier.headers(branchId))
      .send({ priority: 'later' })
      .expect(404);
    const cook = await signInAs(test, 'kitchen', branchId);
    await test.http
      .post(`/kitchen/orders/${order.id}/priority`)
      .set(cook.headers(branchId))
      .send({ priority: 'later' })
      .expect(403);
  });

  it('makes the tickets of an order paid offline when its commands sync', async () => {
    const orderId = uuidv7();
    let seq = 0;
    const command = (type: string, payload: Record<string, unknown>): SyncCommand => {
      seq += 1;
      return {
        id: uuidv7(),
        seq,
        type,
        aggregateId: orderId,
        occurredAt: new Date().toISOString(),
        catalogVersion: 0,
        calcVersion: CALC_VERSION,
        payload: { actorUserId: cashier.userId, ...payload },
      };
    };
    const line = hotdogLine(menu);
    const ticketId = uuidv7();
    const commands = [
      command('order.create', {
        id: orderId,
        invoiceNumber: invoiceNumber(device.code, 1),
        orderType: 'dine_in',
        lines: [line],
        clientTotal: 45_000,
      }),
      command('payment.create', {
        id: uuidv7(),
        method: 'cash',
        amount: 45_000,
        queueNumber: 7,
        kitchenTickets: [{ id: ticketId, stationId: hot.id, itemIds: [line.id] }],
      }),
    ];
    const pushed = await test.http
      .post('/sync/push')
      .set(cashier.headers(branchId))
      .send({ commands })
      .expect(200);
    expect(
      apiSuccessSchema(syncPushResultSchema)
        .parse(pushed.body)
        .data.results.map((result) => result.outcome),
    ).toEqual(['accepted', 'accepted']);
    const [ticket] = await tickets(`orderId=${orderId}`);
    expect(ticket).toMatchObject({ id: ticketId, queueNumber: 7, queuePrefix: 'P01' });

    // Pushed again, nothing doubles.
    await test.http.post('/sync/push').set(cashier.headers(branchId)).send({ commands });
    expect(await tickets(`orderId=${orderId}&state=all`)).toHaveLength(1);
  });
});
