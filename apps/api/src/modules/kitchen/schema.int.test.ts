import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { uuidv7 } from '@fnb/utils';

import { createBranch } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { categories, products } from '../catalog/schema.js';
import { devices } from '../devices/schema.js';
import { orderItems, orders } from '../orders/schema.js';
import { kitchenRoutes, kitchenStations, kitchenTicketItems, kitchenTickets } from './schema.js';

import type { TestApp } from '../../test/test-app.js';

/** Database rules of the kitchen tables (M4-01). */

let test: TestApp;
let branchId: string;
let stationId: string;
let categoryId: string;
let productId: string;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  const [station] = await test.db
    .insert(kitchenStations)
    .values({ branchId, name: { vi: 'Bếp nóng', en: 'Hot kitchen' } })
    .returning({ id: kitchenStations.id });
  stationId = station?.id ?? '';
  const [category] = await test.db
    .insert(categories)
    .values({ name: { vi: 'Hotdog' } })
    .returning({ id: categories.id });
  categoryId = category?.id ?? '';
  const [product] = await test.db
    .insert(products)
    .values({ categoryId, name: { vi: 'Hotdog phô mai' }, kind: 'standard', price: 45_000 })
    .returning({ id: products.id });
  productId = product?.id ?? '';
});

/** Postgres error code of a failed statement (23505 unique, 23514 check). */
async function failureCode(statement: Promise<unknown>): Promise<string | undefined> {
  try {
    await statement;
    return undefined;
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return cause?.code ?? (error as { code?: string }).code;
  }
}

async function paidOrderItem(): Promise<{ orderId: string; itemId: string }> {
  const [device] = await test.db
    .insert(devices)
    .values({
      branchId,
      code: `Q1-P${String(Math.floor(Math.random() * 90) + 10)}`,
      name: 'Quầy 1',
      kind: 'pos',
      tokenHash: uuidv7(),
      secretKey: 'secret',
    })
    .returning({ id: devices.id });
  const [order] = await test.db
    .insert(orders)
    .values({
      branchId,
      deviceId: device?.id ?? null,
      invoiceNumber: `Q1-P01-${String(Date.now()).slice(-6)}`,
      orderType: 'takeaway',
      status: 'sent',
      paymentStatus: 'paid',
      businessDate: '2026-12-04',
      occurredAt: new Date('2026-12-04T03:00:00Z'),
      catalogVersion: 1,
      calcVersion: 1,
      itemsGross: 45_000,
      itemDiscount: 0,
      subtotal: 45_000,
      orderDiscountAmount: 0,
      serviceCharge: 0,
      surchargeTotal: 0,
      taxTotal: 0,
      taxes: [],
      total: 45_000,
      computedTotal: 45_000,
    })
    .returning({ id: orders.id });
  const orderId = order?.id ?? '';
  const [item] = await test.db
    .insert(orderItems)
    .values({
      branchId,
      orderId,
      productId,
      name: { vi: 'Hotdog phô mai' },
      unitPrice: 45_000,
      quantity: 2,
      status: 'sent',
      sortOrder: 0,
      gross: 90_000,
      itemDiscount: 0,
      lineTotal: 90_000,
    })
    .returning({ id: orderItems.id });
  return { orderId, itemId: item?.id ?? '' };
}

describe('kitchen schema', () => {
  it('keeps the warning threshold at or under the late one', async () => {
    expect(
      await failureCode(
        test.db
          .insert(kitchenStations)
          .values({ branchId, name: { vi: 'Bar' }, warnMinutes: 15, overdueMinutes: 10 }),
      ),
    ).toBe('23514');
  });

  it('routes a category or a product, once per branch', async () => {
    await test.db.insert(kitchenRoutes).values({ branchId, stationId, categoryId });
    expect(
      await failureCode(test.db.insert(kitchenRoutes).values({ branchId, stationId, categoryId })),
    ).toBe('23505');
    expect(
      await failureCode(
        test.db.insert(kitchenRoutes).values({ branchId, stationId, categoryId, productId }),
      ),
    ).toBe('23514');
    expect(await failureCode(test.db.insert(kitchenRoutes).values({ branchId, stationId }))).toBe(
      '23514',
    );
    await test.db.insert(kitchenRoutes).values({ branchId, stationId, productId });
    const other = await createBranch(test, 'Q3');
    await test.db.insert(kitchenRoutes).values({ branchId: other, stationId, categoryId });
  });

  it('never cancels more of a ticket line than it has', async () => {
    const { orderId, itemId } = await paidOrderItem();
    const [ticket] = await test.db
      .insert(kitchenTickets)
      .values({
        branchId,
        orderId,
        stationId,
        kind: 'order',
        status: 'waiting',
        orderType: 'takeaway',
        businessDate: '2026-12-04',
        sentAt: new Date('2026-12-04T03:00:00Z'),
      })
      .returning({ id: kitchenTickets.id });
    const line = {
      branchId,
      ticketId: ticket?.id ?? '',
      orderItemId: itemId,
      productId,
      name: { vi: 'Hotdog phô mai' },
      quantity: 2,
      status: 'waiting' as const,
      sortOrder: 0,
    };
    expect(
      await failureCode(
        test.db.insert(kitchenTicketItems).values({ ...line, cancelledQuantity: 3 }),
      ),
    ).toBe('23514');
    await test.db.insert(kitchenTicketItems).values({ ...line, cancelledQuantity: 2 });
  });
});
