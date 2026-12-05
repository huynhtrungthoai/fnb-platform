import { expect, test } from '@playwright/test';
import { z } from 'zod';

import { productReportSchema } from '@fnb/contract';
import { getBusinessDate, uuidv7 } from '@fnb/utils';

import { ADMIN_URL, E2E_OWNER, POS_URL } from '../scripts/e2e-env.ts';
import { ownerApi } from './api.ts';

import type { OwnerApi } from './api.ts';
import type { Browser, Page } from '@playwright/test';

/**
 * M7-08: the whole flow of a sale at the counter, through the real screens.
 * Admin creates a product → the POS opens a shift → sells it at the counter → takes cash → the
 * kitchen screen makes it → the counter calls the number and hands it over → stock goes down by
 * the recipe → the reports show the sale. Setup the flow does not cover (kitchen station,
 * ingredient, goods receipt, recipe) goes through the API.
 */

const PRODUCT = { name: 'Bánh mì E2E', price: 30_000, category: 'Món thêm' };
/** Butter used by one product, in grams. */
const BUTTER_PER_UNIT = 20;
const BUTTER_RECEIVED = 1000;

const pageOf = <T extends z.ZodType>(schema: T) => z.object({ data: z.array(schema) });
const dataOf = <T extends z.ZodType>(schema: T) => z.object({ data: schema });

/** Signs the device in with the owner on its lock screen. */
async function unlock(page: Page): Promise<void> {
  await page.getByRole('radio', { name: 'Chủ quán' }).click();
  for (const digit of E2E_OWNER.pin) {
    await page.getByRole('button', { name: digit, exact: true }).click();
  }
}

/** Registers a new POS device in a fresh browser context and signs the owner in. */
async function registerDevice(
  browser: Browser,
  name: string,
  kind: 'POS quầy' | 'Màn hình bếp (KDS)',
): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(POS_URL);
  await page.getByLabel('Tên đăng nhập').fill(E2E_OWNER.username);
  await page.getByLabel('PIN hoặc mật khẩu').fill(E2E_OWNER.password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.getByLabel('Tên máy').fill(name);
  await page.getByRole('radio', { name: kind }).click();
  await page.getByRole('button', { name: 'Kích hoạt' }).click();
  await page.waitForURL('**/lock');
  await unlock(page);
  return page;
}

async function deviceMenu(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'Menu thiết bị' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function butterOnHand(api: OwnerApi, ingredientId: string): Promise<number> {
  const rows = pageOf(
    z.object({
      ingredientId: z.uuid(),
      levels: z.array(z.object({ branchId: z.uuid(), quantity: z.number() })),
    }),
  ).parse(await api.get(`/inventory/stock?branchId=${api.branchId}`)).data;
  const row = rows.find((candidate) => candidate.ingredientId === ingredientId);
  return row?.levels.find((level) => level.branchId === api.branchId)?.quantity ?? 0;
}

test('a product sold at the counter goes through the kitchen, stock and reports', async ({
  browser,
  request,
}) => {
  const api = await ownerApi(request);

  // Setup outside the flow: a kitchen station showing on screen for the category, and butter in stock.
  const categories = pageOf(z.object({ id: z.uuid(), name: z.object({ vi: z.string() }) })).parse(
    await api.get('/categories'),
  ).data;
  const categoryId = categories.find((row) => row.name.vi === PRODUCT.category)?.id ?? '';
  const stationId = await api.create('/kitchen/stations', {
    name: { vi: 'Bếp chính' },
    receiveMode: 'screen',
  });
  await api.send('PUT', '/kitchen/routes', {
    routes: [{ stationId, categoryId, productId: null }],
  });
  const butterId = await api.create('/inventory/ingredients', {
    code: 'NL-E2E',
    name: { vi: 'Bơ' },
    baseUnit: { vi: 'g' },
  });
  const receiptId = await api.create('/inventory/goods-receipts', {
    id: uuidv7(),
    lines: [{ ingredientId: butterId, unitId: null, quantity: BUTTER_RECEIVED, unitPrice: 200 }],
  });
  await api.send('POST', `/inventory/goods-receipts/${receiptId}/complete`, { payment: null });
  expect(await butterOnHand(api, butterId)).toBe(BUTTER_RECEIVED);

  // 1. Admin creates the product.
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN_URL}/login`);
  await admin.getByLabel('Tên đăng nhập').fill(E2E_OWNER.username);
  await admin.getByLabel('PIN hoặc mật khẩu').fill(E2E_OWNER.password);
  await admin.getByRole('button', { name: 'Đăng nhập' }).click();
  await admin.waitForURL(`${ADMIN_URL}/`);
  await admin.goto(`${ADMIN_URL}/products/new`);
  await admin.getByLabel('Tên món (VI)').fill(PRODUCT.name);
  await admin.getByRole('combobox', { name: 'Nhóm món' }).click();
  await admin.getByRole('option', { name: PRODUCT.category, exact: true }).click();
  await admin.getByLabel('Giá bán').fill(String(PRODUCT.price));
  await admin.getByRole('button', { name: 'Lưu món' }).click();
  await expect(admin.getByRole('button', { name: PRODUCT.name, exact: true })).toBeVisible();
  const products = pageOf(z.object({ id: z.uuid(), name: z.object({ vi: z.string() }) })).parse(
    await api.get(`/products?search=${encodeURIComponent(PRODUCT.name)}`),
  ).data;
  const productId = products.find((row) => row.name.vi === PRODUCT.name)?.id ?? '';
  expect(productId).not.toBe('');
  await api.send('PUT', '/inventory/recipes', {
    targetType: 'product',
    targetId: productId,
    items: [{ ingredientId: butterId, quantity: BUTTER_PER_UNIT }],
  });

  // 2. The counter POS opens a shift with 500,000 in the drawer.
  const pos = await registerDevice(browser, 'Quầy 1', 'POS quầy');
  await pos.waitForURL('**/sale');
  await deviceMenu(pos, 'Ca thu ngân');
  await pos
    .getByRole('group', { name: 'Số tờ 500000' })
    .getByRole('button', { name: 'Tăng số lượng' })
    .click();
  await pos.getByRole('button', { name: 'Mở ca' }).click();
  await expect(pos.getByText(/^CA-Q1-/)).toBeVisible();

  // 3. Order at the counter and 4. pay cash.
  await deviceMenu(pos, 'Bán hàng');
  await pos.getByRole('button', { name: PRODUCT.name, exact: true }).click();
  await pos.getByRole('button', { name: /^Thanh toán/ }).click();
  await pos.getByRole('button', { name: /^Xác nhận thu · Tiền mặt 30\.000\s₫$/ }).click();
  await expect(pos.getByText(/SỐ THỨ TỰ\s*001/)).toBeVisible();
  await expect(pos.getByText('Đã gửi bếp: Bếp chính 1 món')).toBeVisible();

  // 5. The kitchen screen makes it.
  const kitchen = await registerDevice(browser, 'Bếp 1', 'Màn hình bếp (KDS)');
  await kitchen.waitForURL('**/kitchen');
  const ticket = kitchen.getByRole('article', { name: /^Phiếu #001/ });
  await expect(ticket).toContainText(PRODUCT.name);
  await ticket.getByRole('button', { name: 'Bắt đầu làm' }).click();
  await ticket.getByRole('button', { name: 'Xong · báo quầy gọi số' }).click();
  await expect(ticket).toBeHidden();

  // 6. The counter calls the number and hands the order over.
  await deviceMenu(pos, 'Gọi số');
  const ready = pos
    .getByRole('region', { name: 'Món xong · gọi số' })
    .getByRole('article', { name: '#001' });
  await expect(ready).toContainText(PRODUCT.name);
  await ready.getByRole('button', { name: 'Đã giao cho khách' }).click();
  await expect(pos.getByText('Đã giao đơn #001', { exact: true })).toBeVisible();
  await expect(ready).toBeHidden();

  // 7. Stock goes down by the recipe (the deduction runs on a queued job).
  await expect
    .poll(() => butterOnHand(api, butterId), { timeout: 20_000 })
    .toBe(BUTTER_RECEIVED - BUTTER_PER_UNIT);

  // 8. The reports show the sale, through the API and on the Admin report screen.
  const today = getBusinessDate(new Date());
  const sales = dataOf(
    z.object({ summary: z.object({ orderCount: z.number(), net: z.number() }) }),
  ).parse(await api.get(`/reports/sales?from=${today}&to=${today}`)).data;
  expect(sales.summary).toMatchObject({ orderCount: 1, net: PRODUCT.price });
  const sold = dataOf(productReportSchema).parse(
    await api.get(`/reports/products?from=${today}&to=${today}`),
  ).data;
  expect(sold.products.find((row) => row.productId === productId)).toMatchObject({
    quantity: 1,
    revenue: PRODUCT.price,
  });
  await admin.goto(`${ADMIN_URL}/reports?from=${today}&to=${today}`);
  await expect(admin.getByText('30.000 ₫').first()).toBeVisible();
});
