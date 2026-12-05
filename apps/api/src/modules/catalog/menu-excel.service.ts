import { Inject, Injectable } from '@nestjs/common';
import { and, asc, inArray, isNull } from 'drizzle-orm';

import {
  MAX_MENU_IMPORT_ROWS,
  MENU_EXCEL_COLUMNS,
  createProductSchema,
  productKindSchema,
} from '@fnb/contract';
import { createI18n } from '@fnb/i18n';

import { AppError } from '../../common/errors/app-error.js';
import {
  addSheet,
  cellText,
  createWorkbook,
  readWorkbook,
  workbookBytes,
} from '../../common/excel/workbook.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { CategoriesService } from './categories.service.js';
import { ProductsService } from './products.service.js';
import { categories, products, productVariants } from './schema.js';

import type { SheetColumn } from '../../common/excel/workbook.js';
import type { Database } from '../../db/database.js';
import type {
  CreateProduct,
  Locale,
  MenuExcelColumn,
  MenuImportIssue,
  MenuImportMode,
  MenuImportResult,
  MenuImportRow,
} from '@fnb/contract';

/** One row of the menu sheet, as text (export) or as read (import). */
type SheetRow = Record<MenuExcelColumn, string | number | null>;

/** A product gathered from its rows, before it is checked. */
interface ImportedProduct {
  row: number;
  key: string;
  sku: string | null;
  nameVi: string;
  nameEn: string;
  category: string;
  kind: string;
  unit: string;
  price: string;
  taxRatePercent: string;
  isActive: string;
  variants: {
    nameVi: string;
    nameEn: string;
    sku: string;
    price: string;
    isDefault: string;
  }[];
}

/** A product ready to write. */
interface PlannedProduct {
  existingId: string | null;
  categoryName: string;
  input: CreateProduct;
  isActive: boolean;
}

const COLUMN_KIND: Record<MenuExcelColumn, SheetColumn<SheetRow>['kind']> = {
  sku: 'text',
  nameVi: 'text',
  nameEn: 'text',
  category: 'text',
  kind: 'text',
  unit: 'text',
  price: 'money',
  taxRatePercent: 'decimal',
  isActive: 'integer',
  variantNameVi: 'text',
  variantNameEn: 'text',
  variantSku: 'text',
  variantPrice: 'money',
  variantIsDefault: 'integer',
};

/** Case and accent-insensitive key, so "Đồ uống" matches "đồ uống". */
const normalize = (value: string): string => value.trim().toLocaleLowerCase('vi');

/** `1`, `x`, `yes`, `có`… read as true; empty as the default. */
function readFlag(value: string, fallback: boolean): boolean | null {
  const text = normalize(value);
  if (text === '') {
    return fallback;
  }
  if (['1', 'x', 'true', 'yes', 'y', 'có'].includes(text)) {
    return true;
  }
  if (['0', 'false', 'no', 'n', 'không'].includes(text)) {
    return false;
  }
  return null;
}

/** A whole, non-negative amount of VND; null for an empty cell, NaN when unreadable. */
function readMoney(value: string): number | null {
  const text = value.replace(/[\s.,₫đ]/gi, '');
  if (text === '') {
    return null;
  }
  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
}

/**
 * Menu import and export in Excel (MENU-17, M2-14), written on the server like the report
 * exports (D-70). Import goes through `ProductsService` and `CategoriesService`, so it keeps every
 * rule of the menu form (codes, pricing, versions, `catalog.changed`). Preview first, then apply:
 * `apply` writes nothing when any product has an error.
 */
@Injectable()
export class MenuExcelService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly productsService: ProductsService,
    private readonly categoriesService: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  /** The live menu as a workbook, headers in `locale`. */
  async export(locale: Locale): Promise<Buffer> {
    const i18n = createI18n({ locale });
    const t = (key: string) => i18n.t(`menu:excel.${key}`, { defaultValue: key });
    const productRows = await this.db
      .select()
      .from(products)
      .where(isNull(products.deletedAt))
      .orderBy(asc(products.sortOrder), asc(products.createdAt));
    const ids = productRows.map((row) => row.id);
    const variantRows =
      ids.length > 0
        ? await this.db
            .select()
            .from(productVariants)
            .where(and(inArray(productVariants.productId, ids), isNull(productVariants.deletedAt)))
            .orderBy(asc(productVariants.sortOrder))
        : [];
    const categoryRows = await this.db
      .select({ id: categories.id, name: categories.name })
      .from(categories);
    const categoryOf = new Map(categoryRows.map((row) => [row.id, row.name.vi]));
    const rows: SheetRow[] = [];
    for (const product of productRows) {
      const base = {
        sku: product.sku,
        nameVi: product.name.vi,
        nameEn: product.name.en ?? null,
        category: categoryOf.get(product.categoryId) ?? null,
        kind: product.kind,
        unit: product.unit?.vi ?? null,
        price: product.price,
        taxRatePercent: product.taxRateBps === null ? null : product.taxRateBps / 100,
        isActive: product.isActive ? 1 : 0,
      };
      const variants = variantRows.filter((variant) => variant.productId === product.id);
      if (variants.length === 0) {
        rows.push({
          ...base,
          variantNameVi: null,
          variantNameEn: null,
          variantSku: null,
          variantPrice: null,
          variantIsDefault: null,
        });
      }
      for (const variant of variants) {
        rows.push({
          ...base,
          variantNameVi: variant.name.vi,
          variantNameEn: variant.name.en ?? null,
          variantSku: variant.sku,
          variantPrice: variant.price,
          variantIsDefault: variant.isDefault ? 1 : 0,
        });
      }
    }
    const workbook = createWorkbook();
    addSheet<SheetRow>(
      workbook,
      t('sheet'),
      MENU_EXCEL_COLUMNS.map((column) => ({
        header: t(`columns.${column}`),
        kind: COLUMN_KIND[column],
        value: (row) => row[column],
      })),
      rows,
    );
    this.audit.describe({ entityType: 'menu', after: { productCount: productRows.length } });
    return workbookBytes(workbook);
  }

  /** Checks a workbook and, with `apply` and no error, writes it. */
  async import(bytes: Buffer, mode: MenuImportMode, userId: string): Promise<MenuImportResult> {
    const gathered = await this.read(bytes);
    const live = await this.db
      .select({ id: products.id, sku: products.sku, name: products.name })
      .from(products)
      .where(isNull(products.deletedAt));
    const bySku = new Map(
      live.filter((row) => row.sku !== null).map((row) => [row.sku ?? '', row.id]),
    );
    const byName = new Map(live.map((row) => [normalize(row.name.vi), row.id]));
    const categoryRows = await this.db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(isNull(categories.deletedAt));
    const categoryByName = new Map(categoryRows.map((row) => [normalize(row.name.vi), row.id]));
    const newCategories = new Map<string, string>();

    const rows: MenuImportRow[] = [];
    const planned: PlannedProduct[] = [];
    for (const product of gathered) {
      const { issues, plan } = this.check(product, (sku) => bySku.get(sku), byName);
      const category = normalize(product.category);
      if (category !== '' && !categoryByName.has(category)) {
        newCategories.set(category, product.category.trim());
      }
      rows.push({
        row: product.row,
        key: product.key,
        name: product.nameVi,
        action: issues.length > 0 ? 'error' : plan?.existingId ? 'update' : 'create',
        variantCount: product.variants.length,
        issues,
      });
      if (plan && issues.length === 0) {
        planned.push(plan);
      }
    }
    const errorCount = rows.filter((row) => row.action === 'error').length;
    const result: MenuImportResult = {
      mode,
      isApplied: false,
      rows,
      createCount: rows.filter((row) => row.action === 'create').length,
      updateCount: rows.filter((row) => row.action === 'update').length,
      errorCount,
      newCategories: [...newCategories.values()],
    };
    if (mode === 'preview' || errorCount > 0) {
      return result;
    }
    for (const [key, name] of newCategories) {
      const category = await this.categoriesService.create(
        {
          name: { vi: name },
          parentId: null,
          imageMediaId: null,
          color: null,
          showOnPos: true,
          showOnline: true,
        },
        userId,
      );
      categoryByName.set(key, category.id);
    }
    for (const plan of planned) {
      const categoryId = categoryByName.get(normalize(plan.categoryName)) ?? '';
      const input = { ...plan.input, categoryId };
      if (plan.existingId) {
        const before = await this.productsService.getById(plan.existingId);
        // Variants keep their id when the code or the Vietnamese name matches.
        const variants = input.variants.map((variant) => {
          const match = before.variants.find(
            (existing) =>
              (variant.sku !== null && existing.sku === variant.sku) ||
              normalize(existing.name.vi) === normalize(variant.name.vi),
          );
          return match ? { ...variant, id: match.id } : variant;
        });
        const { description: _description, imageMediaId: _image, ...fields } = input;
        await this.productsService.update(plan.existingId, { ...fields, variants });
        if (before.isActive !== plan.isActive) {
          await this.productsService.setActive(plan.existingId, plan.isActive);
        }
      } else {
        const created = await this.productsService.create(input, userId);
        if (!plan.isActive) {
          await this.productsService.setActive(created.id, false);
        }
      }
    }
    // One audit row for the whole import (the product services describe each product first).
    this.audit.describe({
      entityType: 'menu',
      entityId: undefined,
      before: undefined,
      after: {
        createCount: result.createCount,
        updateCount: result.updateCount,
        newCategories: result.newCategories,
      },
    });
    return { ...result, isApplied: true };
  }

  /** Reads the first sheet into products, grouping consecutive variant rows. */
  private async read(bytes: Buffer): Promise<ImportedProduct[]> {
    let sheetRows: { row: number; cells: string[] }[];
    try {
      const workbook = await readWorkbook(bytes);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        throw new Error('no sheet');
      }
      sheetRows = [];
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) {
          return;
        }
        const cells = MENU_EXCEL_COLUMNS.map((_column, index) =>
          cellText(row.getCell(index + 1).value),
        );
        if (cells.some((cell) => cell !== '')) {
          sheetRows.push({ row: rowNumber, cells });
        }
      });
    } catch (error) {
      throw new AppError('IMPORT_FILE_INVALID', 'Not a readable xlsx workbook', { cause: error });
    }
    if (sheetRows.length > MAX_MENU_IMPORT_ROWS) {
      throw new AppError('VALIDATION_FAILED', 'Too many rows', {
        issues: [{ path: 'rows', rule: 'too_many' }],
      });
    }
    const products = new Map<string, ImportedProduct>();
    for (const { row, cells } of sheetRows) {
      const cell = (column: MenuExcelColumn) => cells[MENU_EXCEL_COLUMNS.indexOf(column)] ?? '';
      const sku = cell('sku').toUpperCase();
      const key = sku !== '' ? sku : normalize(cell('nameVi'));
      const product = products.get(key) ?? {
        row,
        key: sku !== '' ? sku : cell('nameVi'),
        sku: sku !== '' ? sku : null,
        nameVi: cell('nameVi'),
        nameEn: cell('nameEn'),
        category: cell('category'),
        kind: cell('kind'),
        unit: cell('unit'),
        price: cell('price'),
        taxRatePercent: cell('taxRatePercent'),
        isActive: cell('isActive'),
        variants: [],
      };
      if (cell('variantNameVi') !== '' || cell('variantPrice') !== '') {
        product.variants.push({
          nameVi: cell('variantNameVi'),
          nameEn: cell('variantNameEn'),
          sku: cell('variantSku'),
          price: cell('variantPrice'),
          isDefault: cell('variantIsDefault'),
        });
      }
      products.set(key, product);
    }
    return [...products.values()];
  }

  /** Validates one product with the rules of the menu form. */
  private check(
    product: ImportedProduct,
    skuId: (sku: string) => string | undefined,
    byName: Map<string, string>,
  ): { issues: MenuImportIssue[]; plan: PlannedProduct | null } {
    const issues: MenuImportIssue[] = [];
    if (product.nameVi.trim() === '') {
      issues.push({ column: 'nameVi', rule: 'required' });
    }
    if (product.category.trim() === '') {
      issues.push({ column: 'category', rule: 'required' });
    }
    const kind = productKindSchema.safeParse(product.kind === '' ? 'standard' : product.kind);
    if (!kind.success) {
      issues.push({ column: 'kind', rule: 'invalid' });
    }
    const price = readMoney(product.price);
    if (Number.isNaN(price)) {
      issues.push({ column: 'price', rule: 'invalid' });
    }
    const tax = product.taxRatePercent.trim() === '' ? null : Number(product.taxRatePercent);
    if (tax !== null && (Number.isNaN(tax) || tax < 0 || tax > 100)) {
      issues.push({ column: 'taxRatePercent', rule: 'invalid' });
    }
    const isActive = readFlag(product.isActive, true);
    if (isActive === null) {
      issues.push({ column: 'isActive', rule: 'invalid' });
    }
    const variants = product.variants.map((variant) => {
      const variantPrice = readMoney(variant.price);
      if (variant.nameVi.trim() === '') {
        issues.push({ column: 'variantNameVi', rule: 'required' });
      }
      if (variantPrice === null || Number.isNaN(variantPrice)) {
        issues.push({
          column: 'variantPrice',
          rule: variantPrice === null ? 'required' : 'invalid',
        });
      }
      const isDefault = readFlag(variant.isDefault, false);
      if (isDefault === null) {
        issues.push({ column: 'variantIsDefault', rule: 'invalid' });
      }
      return {
        name: { vi: variant.nameVi.trim(), ...(variant.nameEn ? { en: variant.nameEn } : {}) },
        sku: variant.sku === '' ? null : variant.sku,
        price: variantPrice ?? 0,
        isDefault: isDefault ?? false,
      };
    });
    if (issues.length > 0) {
      return { issues, plan: null };
    }
    const parsed = createProductSchema.safeParse({
      // Placeholder: the real category id is known once new categories exist (apply).
      categoryId: '00000000-0000-7000-8000-000000000000',
      sku: product.sku,
      name: { vi: product.nameVi.trim(), ...(product.nameEn ? { en: product.nameEn } : {}) },
      kind: kind.success ? kind.data : 'standard',
      price: variants.length > 0 ? null : price,
      unit: product.unit === '' ? null : { vi: product.unit },
      taxRatePercent: tax,
      variants,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({ column: columnOf(issue.path), rule: ruleOf(issue) });
      }
      return { issues, plan: null };
    }
    const existingId =
      (product.sku ? skuId(product.sku) : undefined) ??
      byName.get(normalize(product.nameVi)) ??
      null;
    return {
      issues,
      plan: {
        existingId,
        categoryName: product.category,
        input: parsed.data,
        isActive: isActive ?? true,
      },
    };
  }
}

/** The sheet column of a product field. */
function columnOf(path: readonly PropertyKey[]): MenuExcelColumn | 'row' {
  const [field, , variantField] = path;
  if (field === 'variants') {
    if (variantField === 'sku') {
      return 'variantSku';
    }
    if (variantField === 'price') {
      return 'variantPrice';
    }
    return variantField === 'name' ? 'variantNameVi' : 'variantIsDefault';
  }
  if (field === 'name') {
    return 'nameVi';
  }
  if (field === 'sku' || field === 'price' || field === 'kind' || field === 'taxRatePercent') {
    return field;
  }
  return field === 'unit' ? 'unit' : 'row';
}

/** The rule a Zod issue names (the pricing rules carry theirs). */
function ruleOf(issue: { code: string; message: string }): string {
  if (issue.code === 'custom') {
    return issue.message;
  }
  return 'invalid';
}
