import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import { reportBranchSchema } from './common.js';

/**
 * RPT-20: one product over the period, from the lines of the paid orders (not lines voided
 * before payment). Revenue is what the customers paid for the lines, less what was refunded.
 */
export const productSalesRowSchema = z.object({
  productId: z.uuid(),
  name: localizedTextSchema,
  categoryId: z.uuid().nullable(),
  quantity: z.number().int(),
  refundedQuantity: z.number().int(),
  revenue: z.number().int(),
});

/** RPT-20 row. */
export type ProductSalesRow = z.infer<typeof productSalesRowSchema>;

/** RPT-21: one category of the menu as it is now (lines of deleted products go to `null`). */
export const categorySalesRowSchema = z.object({
  categoryId: z.uuid().nullable(),
  name: localizedTextSchema.nullable(),
  quantity: z.number().int(),
  revenue: z.number().int(),
});

/** RPT-21 row. */
export type CategorySalesRow = z.infer<typeof categorySalesRowSchema>;

/** RPT-22: one option, how many times it was picked and what it added. */
export const modifierSalesRowSchema = z.object({
  modifierId: z.uuid(),
  name: localizedTextSchema,
  groupName: localizedTextSchema.nullable(),
  /** Times picked, counting the line quantity and the option quantity. */
  quantity: z.number().int(),
  /** Price added by the option over those picks. */
  revenue: z.number().int(),
});

/** RPT-22 row. */
export type ModifierSalesRow = z.infer<typeof modifierSalesRowSchema>;

/** The product report (RPT-20 → 22). Products of the menu not sold in the period come last. */
export const productReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  branches: z.array(reportBranchSchema),
  products: z.array(productSalesRowSchema),
  categories: z.array(categorySalesRowSchema),
  modifiers: z.array(modifierSalesRowSchema),
});

/** The product report. */
export type ProductReport = z.infer<typeof productReportSchema>;

/**
 * RPT-23: gross margin of one product, from the stock deducted for its lines at the cost of the
 * sale (INV-34). Only lines with a deduction count (`costedQuantity` of `quantity`): a product
 * without a recipe, or not deducted yet, has a partial or no margin.
 */
export const productMarginRowSchema = z.object({
  productId: z.uuid(),
  quantity: z.number().int(),
  costedQuantity: z.number().int(),
  /** Revenue of the costed lines. */
  revenue: z.number().int(),
  cost: z.number().int(),
  /** revenue − cost. */
  margin: z.number().int(),
  /** margin / revenue × 100, one decimal; null without revenue. */
  marginPercent: z.number().nullable(),
});

/** RPT-23 row. */
export type ProductMarginRow = z.infer<typeof productMarginRowSchema>;

/** `GET /reports/products/margins`, for `report.view_cost`. */
export const productMarginReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  branches: z.array(reportBranchSchema),
  rows: z.array(productMarginRowSchema),
});

/** RPT-23 margins over a period. */
export type ProductMarginReport = z.infer<typeof productMarginReportSchema>;
