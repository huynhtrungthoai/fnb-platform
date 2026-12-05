import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, productMarginReportSchema, productReportSchema } from '@fnb/contract';

import { assignRole, createCustomRole, openSession } from '../../test/auth-helpers.js';
import { createReportShop, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { products } from '../catalog/schema.js';
import { ingredients, saleConsumptions, saleDeductions } from '../inventory/schema.js';
import { WarehousesService } from '../inventory/warehouses.service.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';

/** M7-04: product reports (RPT-20 → 23). */

let test: TestApp;
let shop: ReportShop;

const body = apiSuccessSchema(productReportSchema);
const marginBody = apiSuccessSchema(productMarginReportSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  shop = await createReportShop(test, 'Q1');
});

/** Books what the hotdog line used, as the stock deduction job would (INV-34). */
async function costLine(orderId: string, orderItemId: string, value: number): Promise<void> {
  const warehouse = await test.app.get(WarehousesService).defaultFor(shop.branchId);
  const [ingredient] = await test.db
    .insert(ingredients)
    .values({ code: `NL-${String(value)}`, name: { vi: 'Xúc xích' }, baseUnit: { vi: 'cái' } })
    .returning({ id: ingredients.id });
  // The deduction job may have run already (the line has no recipe); keep its row then.
  await test.db
    .insert(saleDeductions)
    .values({
      orderId,
      branchId: shop.branchId,
      warehouseId: warehouse.id,
      occurredAt: new Date(),
      totalCost: value,
    })
    .onConflictDoNothing();
  await test.db.insert(saleConsumptions).values({
    branchId: shop.branchId,
    orderId,
    orderItemId,
    ingredientId: ingredient?.id ?? '',
    quantity: 2,
    unitCost: value / 2,
    value,
  });
}

describe('GET /reports/products', () => {
  it('ranks products, sums categories and options, and shows margins with report.view_cost', async () => {
    const hotdogs = await sell(test, shop, { hotdogs: 2 });
    await sell(test, shop, { coffees: 1 });
    await sell(test, shop, { hotdogs: 1, unpaid: true });
    await costLine(hotdogs.id, hotdogs.lineIds[0] ?? '', 30_000);
    const [hotdog] = await test.db
      .select({ categoryId: products.categoryId })
      .from(products)
      .where(eq(products.id, shop.menu.hotdog.id));
    const [extra] = await test.db
      .insert(products)
      .values({ categoryId: hotdog?.categoryId ?? '', name: { vi: 'Khoai tây' }, price: 25_000 })
      .returning({ id: products.id });
    const data = body.parse(
      (
        await test.http
          .get(`/reports/products?from=${shop.today}&to=${shop.today}`)
          .set(shop.manager.headers(shop.branchId))
          .expect(200)
      ).body,
    ).data;
    expect(data.products.map((row) => [row.productId, row.quantity, row.revenue])).toEqual([
      [shop.menu.hotdog.id, 2, 90_000],
      [shop.menu.coffee.id, 1, 45_000],
      [extra?.id, 0, 0],
    ]);
    const margins = marginBody.parse(
      (
        await test.http
          .get(`/reports/products/margins?from=${shop.today}&to=${shop.today}`)
          .set(shop.manager.headers(shop.branchId))
          .expect(200)
      ).body,
    ).data;
    expect(margins.rows.find((row) => row.productId === shop.menu.hotdog.id)).toEqual({
      productId: shop.menu.hotdog.id,
      quantity: 2,
      costedQuantity: 2,
      revenue: 90_000,
      cost: 30_000,
      margin: 60_000,
      marginPercent: 66.7,
    });
    // The coffee has no deduction: no costed line, no margin.
    expect(margins.rows.find((row) => row.productId === shop.menu.coffee.id)).toMatchObject({
      costedQuantity: 0,
      revenue: 0,
      cost: 0,
    });
    expect(data.categories).toEqual([
      expect.objectContaining({
        name: { vi: 'Món chính', en: 'Mains' },
        quantity: 3,
        revenue: 135_000,
      }),
    ]);
    expect(data.modifiers).toEqual([
      expect.objectContaining({
        modifierId: shop.menu.coffee.extraShot.id,
        groupName: { vi: 'Đường' },
        quantity: 1,
        revenue: 10_000,
      }),
    ]);
  });

  it('refuses margins without report.view_cost', async () => {
    const hotdogs = await sell(test, shop, { hotdogs: 1 });
    await costLine(hotdogs.id, hotdogs.lineIds[0] ?? '', 15_000);
    const userId = (await createReportShop(test, 'Q2', shop.menu)).cashier.userId;
    await assignRole(test, {
      userId,
      branchId: shop.branchId,
      roleId: await createCustomRole(test, 'Products only', ['report.products']),
    });
    const session = await openSession(test, userId);
    const data = body.parse(
      (
        await test.http
          .get(`/reports/products?from=${shop.today}&to=${shop.today}`)
          .set(session.headers(shop.branchId))
          .expect(200)
      ).body,
    ).data;
    expect(data.products[0]).toMatchObject({ quantity: 1, revenue: 45_000 });
    await test.http
      .get(`/reports/products/margins?from=${shop.today}&to=${shop.today}`)
      .set(session.headers(shop.branchId))
      .expect(403);
    await test.http
      .get(`/reports/products?from=${shop.today}&to=${shop.today}`)
      .set(shop.cashier.headers(shop.branchId))
      .expect(403);
  });
});
