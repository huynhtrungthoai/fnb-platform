import { io } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  kitchenStationSchema,
  kitchenTicketSchema,
  orderSchema,
  REALTIME_PATH,
  syncPushResultSchema,
  syncSnapshotSchema,
} from '@fnb/contract';
import { CALC_VERSION, createKitchenRouter, splitByStation } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from './test/auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from './test/pos-helpers.js';
import { createTestApp } from './test/test-app.js';

import type { TestSession } from './test/auth-helpers.js';
import type { TestMenu } from './test/pos-helpers.js';
import type { TestApp } from './test/test-app.js';
import type {
  KitchenStation,
  KitchenTicket,
  OrderLine,
  SyncCommand,
  SyncSnapshot,
} from '@fnb/contract';
import type { AddressInfo } from 'node:net';
import type { Socket } from 'socket.io-client';

/**
 * M4-17: the kitchen end to end. A cashier POS and a kitchen screen work at the same time over the
 * real socket: paid orders reach the right stations, the kitchen finishes them, the counter hears
 * it and hands the order out; an offline payment keeps the split the POS printed even when the
 * routing changed before it synced; a refund sends a void ticket.
 */

let test: TestApp;
let url: string;
let branchId: string;
let menu: TestMenu;
let categoryId: string;
let pos: { id: string; code: string };
let cashier: TestSession;
let cook: TestSession;
let manager: TestSession;
let hot: KitchenStation;
let bar: KitchenStation;
const opened: Socket[] = [];

const ticketsBody = apiSuccessSchema(kitchenTicketSchema.array());
const orderBody = apiSuccessSchema(orderSchema);

function connect(session: TestSession): Socket {
  const socket = io(url, {
    path: REALTIME_PATH,
    transports: ['websocket'],
    auth: { token: session.token, branchId },
    reconnection: false,
    forceNew: true,
  });
  opened.push(socket);
  return socket;
}

function connected(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.connected) {
      resolve();
      return;
    }
    socket.once('connect', () => {
      resolve();
    });
    socket.once('connect_error', reject);
  });
}

/** Collects every payload of an event the socket hears. */
function collect(socket: Socket, event: string): unknown[] {
  const heard: unknown[] = [];
  socket.on(event, (payload: unknown) => {
    heard.push(payload);
  });
  return heard;
}

async function until(check: () => boolean, ms = 3_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) {
      throw new Error('Timed out waiting for a socket event');
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

beforeAll(async () => {
  test = await createTestApp();
  await test.app.listen(0);
  const address = test.app.getHttpServer().address() as AddressInfo;
  url = `http://127.0.0.1:${String(address.port)}`;
});

afterAll(async () => {
  await test.close();
});

afterEach(() => {
  for (const socket of opened.splice(0)) {
    socket.disconnect();
  }
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  menu = await seedTestMenu(test);
  pos = await createDevice(test, branchId, 'Q1-P01');
  const kds = await createDevice(test, branchId, 'Q1-K01', 'kds');
  cashier = await signInOnDevice(test, 'cashier', branchId, pos.id);
  cook = await signInOnDevice(test, 'kitchen', branchId, kds.id);
  manager = await signInAs(test, 'manager', branchId);
  await openCashSession(test, { branchId, deviceId: pos.id, userId: cashier.userId });
  const station = async (body: object) =>
    apiSuccessSchema(kitchenStationSchema).parse(
      (
        await test.http
          .post('/kitchen/stations')
          .set(manager.headers(branchId))
          .send(body)
          .expect(201)
      ).body,
    ).data;
  hot = await station({ name: { vi: 'Bếp nóng' }, receiveMode: 'both' });
  bar = await station({ name: { vi: 'Bar' }, receiveMode: 'printer' });
  const snapshot = await posSnapshot();
  categoryId =
    snapshot.menu.products.find((product) => product.id === menu.hotdog.id)?.categoryId ?? '';
  // KDS-02: the category goes to the hot kitchen, coffee overrides it to the bar.
  await test.http
    .put('/kitchen/routes')
    .set(manager.headers(branchId))
    .send({
      routes: [
        { stationId: hot.id, categoryId, productId: null },
        { stationId: bar.id, categoryId: null, productId: menu.coffee.id },
      ],
    })
    .expect(200);
});

async function posSnapshot(): Promise<SyncSnapshot> {
  const response = await test.http.get('/sync/snapshot').set(cashier.headers(branchId)).expect(200);
  return apiSuccessSchema(syncSnapshotSchema).parse(response.body).data;
}

/** What the paying POS does (apps/pos `kitchenTicketsFor`): split with its snapshot. */
function deviceSplit(snapshot: SyncSnapshot, lines: readonly OrderLine[]) {
  const router = createKitchenRouter(snapshot.kitchen, {
    categoryOf: (productId) =>
      snapshot.menu.products.find((product) => product.id === productId)?.categoryId ?? null,
    parentOf: (id) =>
      snapshot.menu.categories.find((category) => category.id === id)?.parentId ?? null,
  });
  return splitByStation(lines, router).map((group) => ({
    id: uuidv7(),
    stationId: group.stationId,
    itemIds: group.lines.map((line) => line.id),
  }));
}

async function tickets(query: string, session = cook): Promise<KitchenTicket[]> {
  const response = await test.http
    .get(`/kitchen/tickets?${query}`)
    .set(session.headers(branchId))
    .expect(200);
  return ticketsBody.parse(response.body).data;
}

describe('kitchen flows (M4-17)', () => {
  it('runs a POS and a kitchen screen together over the socket', async () => {
    const kdsSocket = connect(cook);
    const posSocket = connect(cashier);
    await Promise.all([connected(kdsSocket), connected(posSocket)]);
    const created = collect(kdsSocket, 'ticket.created');
    const ready = collect(posSocket, 'order.ready');

    const snapshot = await posSnapshot();
    const lines = [hotdogLine(menu, 2), coffeeLine(menu)];
    const split = deviceSplit(snapshot, lines);
    expect(split.map((group) => group.stationId)).toEqual([hot.id, bar.id]);
    const order = orderBody.parse(
      (
        await test.http
          .post('/orders')
          .set(cashier.headers(branchId))
          .send({
            id: uuidv7(),
            invoiceNumber: invoiceNumber(pos.code, 1),
            orderType: 'dine_in',
            lines,
            catalogVersion: 0,
            calcVersion: CALC_VERSION,
            clientTotal: 135_000,
          })
          .expect(201)
      ).body,
    ).data;
    const paid = orderBody.parse(
      (
        await test.http
          .post(`/orders/${order.id}/payments`)
          .set(cashier.headers(branchId))
          .send({ id: uuidv7(), method: 'cash', amount: order.total, kitchenTickets: split })
          .expect(201)
      ).body,
    ).data;

    await until(() => created.length === 2);
    expect(created).toContainEqual({
      ticketId: split[0]?.id,
      stationId: hot.id,
      orderId: order.id,
      kind: 'order',
    });
    const board = await tickets('state=open');
    expect(board.map((ticket) => ticket.id).sort()).toEqual(split.map((group) => group.id).sort());

    // The kitchen screen finishes the hot ticket; the bar prints on paper and is not waited for.
    await test.http
      .post(`/kitchen/tickets/${split[0]?.id ?? ''}/done`)
      .set(cook.headers(branchId))
      .expect(200);
    await until(() => ready.length === 1);
    expect(ready[0]).toEqual({
      orderId: order.id,
      queueNumber: paid.queueNumber,
      queuePrefix: null,
    });

    const handed = await test.http
      .post(`/orders/${order.id}/hand-over`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(orderBody.parse(handed.body).data.status).toBe('completed');
    expect(await tickets('state=open')).toEqual([]);
  });

  it('keeps the offline split after the routing changed, and voids lines given back', async () => {
    const snapshot = await posSnapshot();
    const line = coffeeLine(menu);
    const split = deviceSplit(snapshot, [line]);
    expect(split[0]?.stationId).toBe(bar.id);

    // Meanwhile the manager moves coffee to the hot kitchen.
    await test.http
      .put('/kitchen/routes')
      .set(manager.headers(branchId))
      .send({ routes: [{ stationId: hot.id, categoryId, productId: null }] })
      .expect(200);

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
        catalogVersion: snapshot.menu.version,
        calcVersion: CALC_VERSION,
        payload: { actorUserId: cashier.userId, ...payload },
      };
    };
    const pushed = await test.http
      .post('/sync/push')
      .set(cashier.headers(branchId))
      .send({
        commands: [
          command('order.create', {
            id: orderId,
            invoiceNumber: invoiceNumber(pos.code, 1),
            orderType: 'takeaway',
            lines: [line],
            clientTotal: 45_000,
          }),
          command('payment.create', {
            id: uuidv7(),
            method: 'cash',
            amount: 45_000,
            queueNumber: 3,
            kitchenTickets: split,
          }),
        ],
      })
      .expect(200);
    expect(
      apiSuccessSchema(syncPushResultSchema)
        .parse(pushed.body)
        .data.results.map((result) => result.outcome),
    ).toEqual(['accepted', 'accepted']);
    const [ticket] = await tickets(`orderId=${orderId}`);
    expect(ticket).toMatchObject({ id: split[0]?.id, stationId: bar.id, queuePrefix: 'P01' });

    const refunder = await signInOnDevice(test, 'manager', branchId, pos.id);
    await test.http
      .post(`/orders/${orderId}/refunds`)
      .set(refunder.headers(branchId))
      .send({ id: uuidv7(), items: null, reason: 'Khách huỷ' })
      .expect(201);
    const all = await tickets(`orderId=${orderId}&state=all`);
    expect(all.find((row) => row.kind === 'order')?.status).toBe('cancelled');
    expect(all.find((row) => row.kind === 'void')).toMatchObject({
      stationId: bar.id,
      voidsTicketId: split[0]?.id,
      items: [{ quantity: 1, status: 'cancelled' }],
    });
  });
});
