import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  kitchenStationSchema,
  kitchenTicketSchema,
  orderSchema,
  pickupBoardSchema,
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
import { auditLogs } from '../audit/schema.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { KitchenStation, KitchenTicket, Order } from '@fnb/contract';

/** M4-09: ticket and line states, the counter's board, `order.ready` and handing out. */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
let cook: TestSession;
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
  cook = await signInAs(test, 'kitchen', branchId);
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

const ticketBody = apiSuccessSchema(kitchenTicketSchema);
const boardBody = apiSuccessSchema(pickupBoardSchema);

async function board() {
  const response = await test.http
    .get('/kitchen/pickup')
    .set(cashier.headers(branchId))
    .expect(200);
  return boardBody.parse(response.body).data;
}

function act(ticket: KitchenTicket | undefined, path: string, body?: object) {
  return test.http
    .post(`/kitchen/tickets/${ticket?.id ?? ''}/${path}`)
    .set(cook.headers(branchId))
    .send(body ?? {});
}

describe('kitchen states and the counter (KDS-21, 24)', () => {
  it('moves lines and tickets, mirrors them on the order and calls the number once all are done', async () => {
    const order = await newOrder();
    const paid = await pay(order);
    const [hotTicket, barTicket] = await tickets(`orderId=${order.id}`);
    expect((await board()).orders[0]).toMatchObject({
      orderId: order.id,
      state: 'waiting',
      itemsDone: 0,
      itemsTotal: 2,
      queueNumber: paid.queueNumber,
    });

    const started = ticketBody.parse((await act(hotTicket, 'start').expect(200)).body).data;
    expect(started).toMatchObject({ status: 'preparing', items: [{ status: 'preparing' }] });
    expect(started.startedAt).not.toBeNull();
    const line = barTicket?.items[0];
    const lineDone = await act(barTicket, `items/${line?.id ?? ''}/status`, { status: 'done' });
    expect(ticketBody.parse(lineDone.body).data.status).toBe('done');
    expect(events.some((event) => event.name === 'order.ready')).toBe(false);
    expect((await board()).orders[0]).toMatchObject({ state: 'preparing', itemsDone: 1 });

    const done = ticketBody.parse((await act(hotTicket, 'done').expect(200)).body).data;
    expect(done.doneAt).not.toBeNull();
    expect(events.filter((event) => event.name === 'order.ready')).toEqual([
      {
        name: 'order.ready',
        payload: { orderId: order.id, queueNumber: paid.queueNumber, queuePrefix: null },
      },
    ]);
    const lines = orderBody.parse(
      (await test.http.get(`/orders/${order.id}`).set(cashier.headers(branchId)).expect(200)).body,
    ).data.lines;
    expect(lines.map((item) => item.status)).toEqual(['ready', 'ready']);
    expect((await board()).orders[0]).toMatchObject({ state: 'ready', itemsDone: 2 });
    await act(hotTicket, 'done').expect(409);

    const handed = await test.http
      .post(`/orders/${order.id}/hand-over`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(orderBody.parse(handed.body).data).toMatchObject({ status: 'completed' });
    expect((await board()).orders).toEqual([]);
    expect((await board()).handedOverToday).toBe(1);
    await test.http
      .post(`/orders/${order.id}/hand-over`)
      .set(cashier.headers(branchId))
      .expect(409);
  });

  it('does not wait for paper-only stations, and closes their tickets when handed out', async () => {
    const admin = await signInAs(test, 'manager', branchId);
    await test.http
      .patch(`/kitchen/stations/${bar.id}`)
      .set(admin.headers(branchId))
      .send({ receiveMode: 'printer' })
      .expect(200);
    const order = await newOrder();
    await pay(order);
    const [hotTicket, barTicket] = await tickets(`orderId=${order.id}`);
    expect((await board()).orders[0]).toMatchObject({ itemsTotal: 1 });
    await act(hotTicket, 'done').expect(200);
    expect(events.some((event) => event.name === 'order.ready')).toBe(true);
    await test.http
      .post(`/orders/${order.id}/hand-over`)
      .set(cashier.headers(branchId))
      .expect(200);
    const all = await tickets(`orderId=${order.id}&state=all`);
    expect(all.find((ticket) => ticket.id === barTicket?.id)?.status).toBe('done');
  });

  it('lets only the kitchen change tickets, at its own branch', async () => {
    const order = await newOrder();
    await pay(order);
    const [ticket] = await tickets(`orderId=${order.id}`);
    await test.http
      .post(`/kitchen/tickets/${ticket?.id ?? ''}/start`)
      .set(cashier.headers(branchId))
      .expect(403);
    const other = await createBranch(test, 'Q3');
    const otherCook = await signInAs(test, 'kitchen', other);
    await test.http
      .post(`/kitchen/tickets/${ticket?.id ?? ''}/start`)
      .set(otherCook.headers(other))
      .expect(404);
    await act(ticket, `items/${uuidv7()}/status`, { status: 'done' }).expect(404);
  });

  it('puts a ticket finished by mistake back, until the order is handed out (KDS-25)', async () => {
    const order = await newOrder();
    await pay(order);
    const [hotTicket, barTicket] = await tickets(`orderId=${order.id}`);
    await act(hotTicket, 'undo').expect(409);
    await act(hotTicket, 'done').expect(200);
    await act(barTicket, 'done').expect(200);
    const since = new Date(Date.now() - 15 * 60_000).toISOString();
    expect(await tickets(`state=done&since=${since}`)).toHaveLength(2);
    expect((await board()).orders[0]?.state).toBe('ready');

    const undone = ticketBody.parse((await act(hotTicket, 'undo').expect(200)).body).data;
    expect(undone).toMatchObject({
      status: 'preparing',
      doneAt: null,
      items: [{ status: 'preparing' }],
    });
    expect((await board()).orders[0]).toMatchObject({ state: 'preparing', itemsDone: 1 });
    const [audit] = await test.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'kitchen_ticket.undo'));
    expect(audit).toMatchObject({ entityType: 'kitchen_ticket', entityId: hotTicket?.id });

    await act(hotTicket, 'done').expect(200);
    await test.http
      .post(`/orders/${order.id}/hand-over`)
      .set(cashier.headers(branchId))
      .expect(200);
    const refused = await act(hotTicket, 'undo').expect(409);
    expect(refused.body).toMatchObject({ error: { code: 'ORDER_NOT_IN_KITCHEN' } });
  });
});
