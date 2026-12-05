import { eq } from 'drizzle-orm';

import { apiSuccessSchema, orderSchema } from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';
import { getBusinessDate, uuidv7 } from '@fnb/utils';

import { cashSessions } from '../modules/cash/schema.js';
import { createAccount, createBranch, openSession } from './auth-helpers.js';
import {
  coffeeLine,
  createDevice,
  hotdogLine,
  invoiceNumber,
  openCashSession,
  seedTestMenu,
  signInOnDevice,
} from './pos-helpers.js';

import type { TestSession } from './auth-helpers.js';
import type { TestMenu } from './pos-helpers.js';
import type { TestApp } from './test-app.js';
import type { Discount, OrderLine, OrderType, PaymentMethod } from '@fnb/contract';

/** A branch with a POS, an open drawer, a cashier and a manager, ready to sell for reports. */
export interface ReportShop {
  branchId: string;
  device: { id: string; code: string };
  menu: TestMenu;
  cashier: TestSession;
  manager: TestSession;
  sessionId: string;
  /** Today's business day of the branch (default time zone and cutoff). */
  today: string;
}

/** Sets up a shop at a new branch `code` (the menu is shared, seed it once per test). */
export async function createReportShop(
  test: TestApp,
  code: string,
  menu?: TestMenu,
): Promise<ReportShop> {
  const branchId = await createBranch(test, code);
  const device = await createDevice(test, branchId, `${code}-P01`);
  const shopMenu = menu ?? (await seedTestMenu(test));
  const cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
  const managerId = await createAccount(test, {
    username: `manager-${code.toLowerCase()}`,
    pin: '135790',
    role: { code: 'manager', branchId },
  });
  const manager = await openSession(test, managerId, { deviceId: device.id });
  const drawer = await openCashSession(test, {
    branchId,
    deviceId: device.id,
    userId: cashier.userId,
    openingFloat: 500_000,
  });
  const today = getBusinessDate(new Date());
  await test.db
    .update(cashSessions)
    .set({ businessDate: today })
    .where(eq(cashSessions.id, drawer.sessionId));
  return {
    branchId,
    device,
    menu: shopMenu,
    cashier,
    manager,
    sessionId: drawer.sessionId,
    today,
  };
}

let invoiceCounter = 0;
const orderBody = apiSuccessSchema(orderSchema);

/** What to sell in one order. */
export interface SaleInput {
  hotdogs?: number;
  coffees?: number;
  orderType?: OrderType;
  method?: PaymentMethod;
  /** A discount on the whole order, set by the manager before payment. */
  discount?: Discount;
  guestCount?: number;
  /** Leave it unpaid. */
  unpaid?: boolean;
}

/** Sells an order through the real endpoints and returns its id and total. */
export async function sell(
  test: TestApp,
  shop: ReportShop,
  input: SaleInput = {},
): Promise<{ id: string; total: number; lineIds: string[] }> {
  invoiceCounter += 1;
  const id = uuidv7();
  const lines: OrderLine[] = [
    ...(input.hotdogs ? [hotdogLine(shop.menu, input.hotdogs)] : []),
    ...(input.coffees ? [coffeeLine(shop.menu, input.coffees)] : []),
  ];
  const gross = (input.hotdogs ?? 0) * 45_000 + (input.coffees ?? 0) * 45_000;
  const created = await test.http
    .post('/orders')
    .set(shop.cashier.headers(shop.branchId))
    .send({
      id,
      invoiceNumber: invoiceNumber(shop.device.code, invoiceCounter),
      orderType: input.orderType ?? 'takeaway',
      lines,
      guestCount: input.guestCount ?? null,
      catalogVersion: 0,
      calcVersion: CALC_VERSION,
      clientTotal: gross,
    });
  if (created.status !== 201) {
    throw new Error(`order not created: ${JSON.stringify(created.body)}`);
  }
  let total = gross;
  if (input.discount) {
    const discounted = await test.http
      .put(`/orders/${id}/discount`)
      .set(shop.manager.headers(shop.branchId))
      .send({ discount: input.discount, reason: 'Khách quen' });
    if (discounted.status !== 200) {
      throw new Error(`discount refused: ${JSON.stringify(discounted.body)}`);
    }
    total = orderBody.parse(discounted.body).data.total;
  }
  if (!input.unpaid) {
    const paid = await test.http
      .post(`/orders/${id}/payments`)
      .set(shop.cashier.headers(shop.branchId))
      .send({ id: uuidv7(), method: input.method ?? 'cash', amount: total });
    if (paid.status !== 201) {
      throw new Error(`payment refused: ${JSON.stringify(paid.body)}`);
    }
  }
  const order = await test.http.get(`/orders/${id}`).set(shop.cashier.headers(shop.branchId));
  const data = orderBody.parse(order.body).data;
  return { id, total, lineIds: data.lines.map((line) => line.id) };
}

/** Refunds part or all of an order as the manager. */
export async function refundOrder(
  test: TestApp,
  shop: ReportShop,
  orderId: string,
  items: { itemId: string; quantity: number }[] | null,
): Promise<string> {
  const id = uuidv7();
  const response = await test.http
    .post(`/orders/${orderId}/refunds`)
    .set(shop.manager.headers(shop.branchId))
    .send({ id, items, reason: 'Món không đạt' });
  if (response.status !== 201) {
    throw new Error(`refund refused: ${JSON.stringify(response.body)}`);
  }
  return id;
}
