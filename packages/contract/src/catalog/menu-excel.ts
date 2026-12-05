import { z } from 'zod';

import { localeSchema } from '../locale.js';

/**
 * Columns of the menu workbook (MENU-17, M2-14), in order. Import reads columns by position, so
 * a file exported in either language imports the same; headers are only for people. One row per
 * product without variants, one row per variant otherwise (the product columns repeated).
 */
export const MENU_EXCEL_COLUMNS = [
  'sku',
  'nameVi',
  'nameEn',
  'category',
  'kind',
  'unit',
  'price',
  'taxRatePercent',
  'isActive',
  'variantNameVi',
  'variantNameEn',
  'variantSku',
  'variantPrice',
  'variantIsDefault',
] as const;

/** A column of the menu workbook. */
export type MenuExcelColumn = (typeof MENU_EXCEL_COLUMNS)[number];

/** Most product rows one import reads. */
export const MAX_MENU_IMPORT_ROWS = 2000;

/** Largest menu workbook accepted, in bytes. */
export const MAX_MENU_IMPORT_BYTES = 5 * 1024 * 1024;

/** Query of `GET /menu/export`: language of the headers. */
export const menuExportQuerySchema = z.object({
  lang: localeSchema.default('vi'),
});

/** Query of `GET /menu/export`. */
export type MenuExportQuery = z.infer<typeof menuExportQuerySchema>;

/** `preview` checks the file and writes nothing; `apply` writes it when there is no error. */
export const menuImportModeSchema = z.enum(['preview', 'apply']);

/** Mode of `POST /menu/import`. */
export type MenuImportMode = z.infer<typeof menuImportModeSchema>;

/** Query of `POST /menu/import`. */
export const menuImportQuerySchema = z.object({
  mode: menuImportModeSchema.default('preview'),
});

/** Query of `POST /menu/import`. */
export type MenuImportQuery = z.infer<typeof menuImportQuerySchema>;

/** A problem with one cell: the column and a rule, translated by the client. */
export const menuImportIssueSchema = z.object({
  column: z.enum([...MENU_EXCEL_COLUMNS, 'row']),
  rule: z.string(),
});

/** A problem with one cell. */
export type MenuImportIssue = z.infer<typeof menuImportIssueSchema>;

/** What the import does with one product (its first row in the file). */
export const menuImportRowSchema = z.object({
  /** Row number in the sheet, counting the header as row 1. */
  row: z.number().int(),
  /** Product code, or its Vietnamese name when it has no code. */
  key: z.string(),
  name: z.string(),
  action: z.enum(['create', 'update', 'error']),
  variantCount: z.number().int(),
  issues: z.array(menuImportIssueSchema),
});

/** What the import does with one product. */
export type MenuImportRow = z.infer<typeof menuImportRowSchema>;

/** Result of `POST /menu/import`. */
export const menuImportResultSchema = z.object({
  mode: menuImportModeSchema,
  /** True once written (`apply` and no error). */
  isApplied: z.boolean(),
  rows: z.array(menuImportRowSchema),
  createCount: z.number().int(),
  updateCount: z.number().int(),
  errorCount: z.number().int(),
  /** Categories the file names that do not exist yet; created as top-level categories. */
  newCategories: z.array(z.string()),
});

/** Result of `POST /menu/import`. */
export type MenuImportResult = z.infer<typeof menuImportResultSchema>;
