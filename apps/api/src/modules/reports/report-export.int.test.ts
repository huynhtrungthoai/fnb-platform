import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { XLSX_MEDIA_TYPE } from '@fnb/contract';

import { signInAs } from '../../test/auth-helpers.js';
import { createReportShop, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { auditLogs } from '../audit/schema.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Response } from 'supertest';

/** M7-06: Excel export of the reports (RPT-51). */

let test: TestApp;
let shop: ReportShop;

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

/** Collects the binary body of a response into a Buffer. */
function binary(response: Response, callback: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => {
    callback(null, Buffer.concat(chunks));
  });
}

async function download(query: string, session = shop.manager): Promise<ExcelJS.Workbook> {
  const response = await test.http
    .get(`/reports/export?${query}`)
    .set(session.headers(shop.branchId))
    .buffer(true)
    .parse(binary)
    .expect(200);
  expect(response.headers['content-type']).toContain(XLSX_MEDIA_TYPE);
  const workbook = new ExcelJS.Workbook();
  // The response body is a Node Buffer, which exceljs reads at run time.
  await workbook.xlsx.load(response.body as ExcelJS.Buffer);
  return workbook;
}

describe('GET /reports/export', () => {
  it('writes the revenue report with headers in the asked language', async () => {
    await sell(test, shop, { hotdogs: 2 });
    await sell(test, shop, { coffees: 1, method: 'card' });
    const english = await download(`report=sales&from=${shop.today}&to=${shop.today}&lang=en`);
    expect(english.worksheets.map((sheet) => sheet.name)).toContain('Revenue breakdown');
    const summary = english.getWorksheet('Revenue breakdown');
    expect(summary?.getRow(1).getCell(1).value).toBe('Item');
    const net = summary
      ?.getSheetValues()
      .find((row) => Array.isArray(row) && row[1] === 'Net revenue');
    expect(Array.isArray(net) ? net[2] : null).toBe(135_000);
    const methods = english.getWorksheet('By method');
    expect(methods?.getRow(2).getCell(1).value).toBe('Cash');
    expect(methods?.getRow(2).getCell(2).value).toBe(90_000);

    const vietnamese = await download(`report=sales&from=${shop.today}&to=${shop.today}`);
    expect(vietnamese.getWorksheet('Tách doanh thu')?.getRow(1).getCell(1).value).toBe('Khoản mục');
    const audit = await test.db.select({ action: auditLogs.action }).from(auditLogs);
    expect(audit.filter((row) => row.action === 'report.export')).toHaveLength(2);
  });

  it('exports products, control, branches and the stock reports', async () => {
    await sell(test, shop, { hotdogs: 1 });
    const products = await download(`report=products&from=${shop.today}&to=${shop.today}`);
    expect(products.getWorksheet('Món')?.getRow(2).getCell(2).value).toBe(1);
    const control = await download(`report=control&from=${shop.today}&to=${shop.today}`);
    expect(control.worksheets).toHaveLength(5);
    const branches = await download(`report=branches&date=${shop.today}`);
    expect(branches.getWorksheet('So sánh chi nhánh')?.getRow(2).getCell(2).value).toBe(45_000);
    const stock = await download(`report=stock-movements&from=${shop.today}&to=${shop.today}`);
    expect(stock.getWorksheet('Nhập xuất tồn')?.getRow(1).getCell(2).value).toBe('Nguyên liệu');
  });

  it('needs report.export and the permission of the report itself', async () => {
    await test.http
      .get(`/reports/export?report=sales&from=${shop.today}&to=${shop.today}`)
      .set(shop.cashier.headers(shop.branchId))
      .expect(403);
    // The stock keeper holds report.inventory but neither report.export nor report.sales.
    const keeper = await signInAs(test, 'stock_keeper', shop.branchId);
    await test.http
      .get(`/reports/export?report=stock-movements&from=${shop.today}&to=${shop.today}`)
      .set(keeper.headers(shop.branchId))
      .expect(403);
    await test.http
      .get('/reports/export?report=sales')
      .set(shop.manager.headers(shop.branchId))
      .expect(400);
  });
});
