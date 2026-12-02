import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  apiPageSchema,
  apiSuccessSchema,
  orderSchema,
  orderSummarySchema,
} from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  hotdogLine,
  invoiceNumber,
  seedTestMenu,
  signInOnDevice,
} from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { products } from '../catalog/schema.js';
import { OrdersService } from './orders.service.js';
import { orderEvents, orders } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { CreateOrderInput, Order } from '@fnb/contract';
import type { Response } from 'supertest';

/** M3-08: create and edit orders; the server recomputes with pos-core and keeps snapshots. */

let test: TestApp;
let branchId: string;
let device: { id: string; code: string };
let menu: TestMenu;
let cashier: TestSession;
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
  counter = 0;
});

const orderBody = apiSuccessSchema(orderSchema);
const errorOf = (response: Response) => apiErrorSchema.parse(response.body).error;

function newOrder(overrides: Partial<CreateOrderInput> = {}): CreateOrderInput {
  counter += 1;
  return {
    id: uuidv7(),
    invoiceNumber: invoiceNumber(device.code, counter),
    orderType: 'takeaway',
    lines: [hotdogLine(menu, 2)],
    catalogVersion: 0,
    calcVersion: CALC_VERSION,
    clientTotal: 90_000,
    ...overrides,
  };
}

async function create(body: CreateOrderInput, session = cashier): Promise<Response> {
  return test.http.post('/orders').set(session.headers(branchId)).send(body);
}

async function createOk(body: CreateOrderInput = newOrder()): Promise<Order> {
  const response = await create(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return orderBody.parse(response.body).data;
}

describe('POST /orders', () => {
  it('creates a draft with names and prices from the menu', async () => {
    const order = await createOk(
      newOrder({ lines: [hotdogLine(menu, 2), coffeeLine(menu)], clientTotal: 135_000 }),
    );
    expect(order).toMatchObject({
      status: 'draft',
      paymentStatus: 'unpaid',
      deviceId: device.id,
      total: 135_000,
      computedTotal: 135_000,
      subtotal: 135_000,
      calcVersion: CALC_VERSION,
      isOffline: false,
      flags: [],
    });
    expect(order.lines.map((line) => [line.name.vi, line.lineTotal])).toEqual([
      ['Hotdog phô mai', 90_000],
      ['Cà phê sữa', 45_000],
    ]);
    expect(order.lines[1]?.modifiers).toHaveLength(1);
    expect(order.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('takes the server price when the device sent another one with the right total', async () => {
    const line = { ...hotdogLine(menu), unitPrice: 1, name: { vi: 'Sai tên' } };
    const order = await createOk(newOrder({ lines: [line], clientTotal: 45_000 }));
    expect(order.lines[0]).toMatchObject({ unitPrice: 45_000, name: { vi: 'Hotdog phô mai' } });
  });

  it('refuses a total that differs from the server and stores nothing', async () => {
    const body = newOrder({ clientTotal: 80_000 });
    const response = await create(body);
    expect(response.status).toBe(409);
    expect(errorOf(response)).toMatchObject({
      code: 'ORDER_TOTAL_MISMATCH',
      params: { total: 90_000 },
    });
    expect(await test.db.select().from(orders)).toHaveLength(0);
  });

  it('refuses lines that do not match the menu', async () => {
    const coffee = { ...coffeeLine(menu), variantId: null };
    const unknown = { ...hotdogLine(menu), productId: uuidv7() };
    const response = await create(newOrder({ lines: [coffee, unknown], clientTotal: 0 }));
    expect(response.status).toBe(400);
    expect(errorOf(response)).toMatchObject({
      code: 'ORDER_LINE_INVALID',
      issues: [
        { path: 'lines.0', rule: 'variant_required' },
        { path: 'lines.1', rule: 'unknown_product' },
      ],
    });
  });

  it('refuses a device that prices with other rules', async () => {
    const response = await create(newOrder({ calcVersion: CALC_VERSION + 1 }));
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('CALC_VERSION_MISMATCH');
  });

  it('answers a repeated create with the stored order', async () => {
    const body = newOrder();
    const first = await createOk(body);
    const again = await create(body);
    expect(again.status).toBe(201);
    expect(orderBody.parse(again.body).data.id).toBe(first.id);
    const other = await create({ ...body, invoiceNumber: invoiceNumber(device.code, 99) });
    expect(errorOf(other).code).toBe('CONFLICT');
  });

  it('refuses an invoice number already used', async () => {
    const first = await createOk();
    const response = await create(newOrder({ invoiceNumber: first.invoiceNumber }));
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('INVOICE_NUMBER_TAKEN');
  });

  it('needs a staff session on a device and the order.create permission', async () => {
    const manager = await signInAs(test, 'manager', branchId);
    const noDevice = await create(newOrder(), manager);
    expect(noDevice.status).toBe(403);
    expect(errorOf(noDevice).code).toBe('DEVICE_SESSION_REQUIRED');

    const staff = await signInOnDevice(test, 'staff', branchId, device.id);
    expect((await create(newOrder(), staff)).status).toBe(201);
    const kitchen = await signInOnDevice(test, 'kitchen', branchId, device.id);
    expect(errorOf(await create(newOrder(), kitchen)).code).toBe('PERMISSION_DENIED');
  });
});

describe('PUT /orders/:id', () => {
  it('replaces the cart and keeps what was sold as sold', async () => {
    const order = await createOk();
    // The menu changes after the sale: the stored line keeps its name and price.
    await test.db
      .update(products)
      .set({ name: { vi: 'Tên mới' }, price: 50_000 })
      .where(eq(products.id, menu.hotdog.id));
    const reloaded = await test.http
      .get(`/orders/${order.id}`)
      .set(cashier.headers(branchId))
      .expect(200);
    expect(orderBody.parse(reloaded.body).data.lines[0]).toMatchObject({
      name: { vi: 'Hotdog phô mai' },
      unitPrice: 45_000,
    });

    const response = await test.http
      .put(`/orders/${order.id}`)
      .set(cashier.headers(branchId))
      .send({
        orderType: 'dine_in',
        lines: [coffeeLine(menu, 2)],
        note: 'Ít đá',
        guestCount: 2,
        surcharges: [{ id: uuidv7(), label: 'Hộp', amount: 2_000, isTaxable: false }],
        catalogVersion: 5,
        calcVersion: CALC_VERSION,
        clientTotal: 92_000,
      })
      .expect(200);
    const updated = orderBody.parse(response.body).data;
    expect(updated).toMatchObject({
      orderType: 'dine_in',
      total: 92_000,
      surchargeTotal: 2_000,
      note: 'Ít đá',
      guestCount: 2,
    });
    expect(updated.lines).toHaveLength(1);
    const events = await test.db
      .select({ type: orderEvents.type })
      .from(orderEvents)
      .where(eq(orderEvents.orderId, order.id));
    expect(events.map((event) => event.type)).toEqual(['created', 'updated']);
  });

  it('refuses to edit an order that is no longer an unpaid draft', async () => {
    const order = await createOk();
    await test.db.update(orders).set({ status: 'voided' }).where(eq(orders.id, order.id));
    const response = await test.http
      .put(`/orders/${order.id}`)
      .set(cashier.headers(branchId))
      .send({
        orderType: 'takeaway',
        lines: [],
        catalogVersion: 0,
        calcVersion: CALC_VERSION,
        clientTotal: 0,
      });
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('ORDER_NOT_EDITABLE');
  });
});

describe('GET /orders', () => {
  it('lists the orders of the branch only', async () => {
    const order = await createOk();
    const otherBranch = await createBranch(test, 'Q3');
    const response = await test.http
      .get('/orders?status=draft')
      .set(cashier.headers(branchId))
      .expect(200);
    const page = apiPageSchema(orderSummarySchema).parse(response.body);
    expect(page.data.map((row) => row.id)).toEqual([order.id]);
    expect(page.meta.total).toBe(1);

    const owner = await signInAs(test, 'owner', null);
    await test.http.get(`/orders/${order.id}`).set(owner.headers(otherBranch)).expect(404);
  });
});

describe('offline commands', () => {
  it('keeps the device numbers and flags the order when they differ', async () => {
    const service = test.app.get(OrdersService);
    const occurredAt = new Date('2026-12-01T16:30:00Z');
    const line = { ...hotdogLine(menu), unitPrice: 40_000 };
    const order = await service.create(
      {
        mode: 'offline',
        branchId,
        deviceId: device.id,
        actorUserId: cashier.userId,
        occurredAt,
        receivedAt: new Date(),
        flags: [],
      },
      {
        ...newOrder({ lines: [line] }),
        note: null,
        customerName: null,
        customerPhone: null,
        deliveryAddress: null,
        guestCount: null,
        surcharges: [],
        clientTotal: 40_000,
      },
    );
    expect(order).toMatchObject({
      total: 40_000,
      computedTotal: 40_000,
      isOffline: true,
      flags: ['PRICE_MISMATCH'],
      // 23:30 in Ho Chi Minh City on 1 December, cutoff 00:00.
      businessDate: '2026-12-01',
    });
    expect(order.lines[0]?.unitPrice).toBe(40_000);
  });
});
