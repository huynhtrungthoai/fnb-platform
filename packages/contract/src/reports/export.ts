import { z } from 'zod';

import { localeSchema } from '../locale.js';
import { orderTypeSchema } from '../orders/order-lines.js';
import { reportScopeSchema } from './common.js';
import { salesGroupBySchema } from './sales.js';

/** Reports that export to Excel (RPT-51), with the permission each one needs. */
export const REPORT_EXPORT_KINDS = {
  sales: 'report.sales',
  products: 'report.products',
  control: 'report.control',
  branches: 'report.sales',
  'stock-movements': 'report.inventory',
  'consumption-variance': 'report.inventory',
} as const;

/** A report that exports to Excel. */
export const reportExportKindSchema = z.enum([
  'sales',
  'products',
  'control',
  'branches',
  'stock-movements',
  'consumption-variance',
]);

/** A report that exports to Excel. */
export type ReportExportKind = z.infer<typeof reportExportKindSchema>;

/**
 * Query of `GET /reports/export` (RPT-51): the same filters as the report on screen, plus the
 * language of the column headers (40: files are written in the reader's language). `branches`
 * reads `date`; the others read `from` and `to`.
 */
export const reportExportQuerySchema = z.object({
  report: reportExportKindSchema,
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  date: z.iso.date().optional(),
  scope: reportScopeSchema.default('branch'),
  orderType: orderTypeSchema.optional(),
  groupBy: salesGroupBySchema.default('day'),
  groupId: z.uuid().optional(),
  lang: localeSchema.default('vi'),
});

/** Query of `GET /reports/export`. */
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

/** Query of `GET /reports/export`, before defaults apply. */
export type ReportExportInput = z.input<typeof reportExportQuerySchema>;

/** Media type of the exported workbooks. */
export const XLSX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
