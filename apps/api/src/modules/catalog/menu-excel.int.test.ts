import { eq, isNull } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, menuImportResultSchema, XLSX_MEDIA_TYPE } from '@fnb/contract';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { seedTestMenu } from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { auditLogs } from '../audit/schema.js';
import { categories, products, productVariants } from './schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { Response } from 'supertest';

/** M2-14: menu import and export in Excel (MENU-17). */

let test: TestApp;
let owner: TestSession;
let menu: TestMenu;

const resultBody = apiSuccessSchema(menuImportResultSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  await createBranch(test, 'Q1');
  owner = await signInAs(test, 'owner', null);
  menu = await seedTestMenu(test);
  await test.db.update(products).set({ sku: 'HD01' }).where(eq(products.id, menu.hotdog.id));
});

function binary(response: Response, callback: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => {
    callback(null, Buffer.concat(chunks));
  });
}

/** A workbook in the layout of the export: header row, then one row per product or variant. */
async function workbookOf(rows: (string | number | null)[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Món');
  sheet.addRow(['sku', 'nameVi', 'nameEn', 'category', 'kind', 'unit', 'price', 'tax', 'active']);
  for (const row of rows) {
    sheet.addRow(row);
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

const upload = (bytes: Buffer, mode: 'preview' | 'apply', session = owner) =>
  test.http
    .post(`/menu/import?mode=${mode}`)
    .set(session.headers())
    .set('content-type', XLSX_MEDIA_TYPE)
    .send(bytes);

describe('GET /menu/export', () => {
  it('writes one row per product or variant, headers in the asked language', async () => {
    const response = await test.http
      .get('/menu/export?lang=en')
      .set(owner.headers())
      .buffer(true)
      .parse(binary)
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(response.body as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet('Products');
    expect(sheet?.getRow(1).getCell(1).value).toBe('Product code');
    const rows = (sheet?.getSheetValues() ?? [])
      .filter((row): row is ExcelJS.CellValue[] => Array.isArray(row))
      .slice(1);
    // Hotdog (no variants) and the coffee's two sizes.
    expect(rows).toHaveLength(3);
    expect(rows[0]?.slice(1, 8)).toEqual([
      'HD01',
      'Hotdog phô mai',
      'Cheese hotdog',
      'Món chính',
      'standard',
      undefined,
      45_000,
    ]);
    expect(rows.map((row) => row[10])).toEqual([undefined, 'M', 'L']);
  });

  it('needs menu.import_export', async () => {
    const branchId = await createBranch(test, 'Q3');
    const manager = await signInAs(test, 'manager', branchId);
    await test.http.get('/menu/export').set(manager.headers(branchId)).expect(403);
  });
});

describe('POST /menu/import', () => {
  const file = () =>
    workbookOf([
      // Update of the hotdog by its code: new price and English name.
      ['HD01', 'Hotdog phô mai', 'Cheese dog', 'Món chính', 'standard', 'cái', 49_000, null, 1],
      // A new product with two sizes in a new category.
      [
        'TS01',
        'Trà sữa',
        'Milk tea',
        'Đồ uống',
        '',
        'ly',
        null,
        null,
        1,
        'M',
        'Medium',
        null,
        30_000,
        1,
      ],
      [
        'TS01',
        'Trà sữa',
        'Milk tea',
        'Đồ uống',
        '',
        'ly',
        null,
        null,
        1,
        'L',
        'Large',
        null,
        35_000,
        0,
      ],
    ]);

  it('previews without writing, then applies the products, variants and categories', async () => {
    const preview = resultBody.parse((await upload(await file(), 'preview').expect(201)).body).data;
    expect(preview).toMatchObject({
      mode: 'preview',
      isApplied: false,
      createCount: 1,
      updateCount: 1,
      errorCount: 0,
      newCategories: ['Đồ uống'],
    });
    expect(preview.rows.map((row) => [row.key, row.action, row.variantCount])).toEqual([
      ['HD01', 'update', 0],
      ['TS01', 'create', 2],
    ]);
    const before = await test.db.select().from(products).where(eq(products.sku, 'TS01'));
    expect(before).toHaveLength(0);

    const applied = resultBody.parse((await upload(await file(), 'apply').expect(201)).body).data;
    expect(applied.isApplied).toBe(true);
    const [hotdog] = await test.db.select().from(products).where(eq(products.id, menu.hotdog.id));
    expect(hotdog).toMatchObject({
      price: 49_000,
      name: { vi: 'Hotdog phô mai', en: 'Cheese dog' },
    });
    const [tea] = await test.db.select().from(products).where(eq(products.sku, 'TS01'));
    const sizes = await test.db
      .select({
        name: productVariants.name,
        price: productVariants.price,
        isDefault: productVariants.isDefault,
      })
      .from(productVariants)
      .where(eq(productVariants.productId, tea?.id ?? ''));
    expect(sizes).toEqual([
      { name: { vi: 'M', en: 'Medium' }, price: 30_000, isDefault: true },
      { name: { vi: 'L', en: 'Large' }, price: 35_000, isDefault: false },
    ]);
    const drinks = await test.db
      .select({ id: categories.id })
      .from(categories)
      .where(isNull(categories.deletedAt));
    expect(drinks).toHaveLength(2);
    const audit = await test.db.select({ action: auditLogs.action }).from(auditLogs);
    expect(audit.some((row) => row.action === 'menu.import')).toBe(true);

    // Importing the same file again changes nothing new: both are updates now.
    const again = resultBody.parse((await upload(await file(), 'preview').expect(201)).body).data;
    expect(again).toMatchObject({ createCount: 0, updateCount: 2, newCategories: [] });
  });

  it('lists the errors of each product and writes nothing while there are some', async () => {
    const bad = await workbookOf([
      ['', '', '', 'Món chính', 'standard', null, 10_000, null, 1],
      ['X1', 'Món lạ', '', 'Món chính', 'weird', null, 10_000, null, 1],
      ['X2', 'Món không giá', '', 'Món chính', 'standard', null, null, null, 1],
      ['X3', 'Món tốt', '', 'Món chính', 'standard', null, 20_000, null, 1],
    ]);
    const result = resultBody.parse((await upload(bad, 'apply').expect(201)).body).data;
    expect(result.isApplied).toBe(false);
    expect(result.errorCount).toBe(3);
    expect(result.rows.map((row) => [row.key, row.action, row.issues])).toEqual([
      ['', 'error', [{ column: 'nameVi', rule: 'required' }]],
      ['X1', 'error', [{ column: 'kind', rule: 'invalid' }]],
      ['X2', 'error', [{ column: 'price', rule: 'required' }]],
      ['X3', 'create', []],
    ]);
    const written = await test.db.select().from(products).where(eq(products.sku, 'X3'));
    expect(written).toHaveLength(0);
  });

  it('refuses a file that is not a workbook and a caller without the permission', async () => {
    await upload(Buffer.from('not a workbook'), 'preview').expect(400);
    const branchId = await createBranch(test, 'Q3');
    const manager = await signInAs(test, 'manager', branchId);
    await test.http
      .post('/menu/import')
      .set(manager.headers(branchId))
      .set('content-type', XLSX_MEDIA_TYPE)
      .send(await file())
      .expect(403);
  });
});
