import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';

/** Longest period of an inventory report, in days. */
export const MAX_INVENTORY_REPORT_DAYS = 366;

/** Query of the inventory reports: business days of the branch, both included. */
export const inventoryReportQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  groupId: z.uuid().optional(),
});

/** Query of the inventory reports. */
export type InventoryReportQuery = z.infer<typeof inventoryReportQuerySchema>;

const ingredientFields = {
  ingredientId: z.uuid(),
  code: z.string(),
  name: localizedTextSchema,
  baseUnit: localizedTextSchema,
  groupId: z.uuid().nullable(),
};

/**
 * A row of the stock movement report (INV-45). Quantities in the base unit; values whole VND,
 * null without `inventory.view_cost`.
 */
export const stockMovementReportRowSchema = z.object({
  ...ingredientFields,
  openingQuantity: z.number(),
  /** Goods received, > 0. */
  receiptQuantity: z.number(),
  /** Refunds given back to stock, > 0. */
  refundReturnQuantity: z.number(),
  /** Taken out by sales, as a positive number. */
  saleQuantity: z.number(),
  /** Written off, as a positive number. */
  issueQuantity: z.number(),
  /** Manual and stock-count adjustments, signed. */
  adjustmentQuantity: z.number(),
  /** Reversals, signed. */
  reversalQuantity: z.number(),
  /** Sum of the movements into stock. */
  inQuantity: z.number(),
  /** Sum of the movements out of stock, as a positive number. */
  outQuantity: z.number(),
  /** opening + in − out. */
  closingQuantity: z.number(),
  openingValue: z.number().int().nullable(),
  inValue: z.number().int().nullable(),
  /** Positive. */
  outValue: z.number().int().nullable(),
  closingValue: z.number().int().nullable(),
});

/** A row of the stock movement report. */
export type StockMovementReportRow = z.infer<typeof stockMovementReportRowSchema>;

/** Stock movement report of the branch over a period (INV-45). */
export const stockMovementReportSchema = z.object({
  branchId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  rows: z.array(stockMovementReportRowSchema),
  /** Null without `inventory.view_cost`. */
  totals: z
    .object({
      openingValue: z.number().int(),
      inValue: z.number().int(),
      outValue: z.number().int(),
      closingValue: z.number().int(),
    })
    .nullable(),
});

/** Stock movement report of the branch. */
export type StockMovementReport = z.infer<typeof stockMovementReportSchema>;

/**
 * A row of the consumption variance report (INV-46): what recipes say was used against what the
 * stock counts found. Quantities in the base unit; values null without `inventory.view_cost`.
 */
export const consumptionVarianceRowSchema = z.object({
  ...ingredientFields,
  /** Recipe consumption of the period's sales, less what the period's refunds took back. */
  theoreticalQuantity: z.number(),
  /** INV-32: what the period's refunds used that was not given back to stock. */
  refundWasteQuantity: z.number(),
  /** Write-offs, net of their reversals. */
  writeOffQuantity: z.number(),
  /** Stock-count adjustments net of their reversals, signed; < 0 is a shortage. */
  countDifferenceQuantity: z.number(),
  /** theoretical + refund waste + write-off − count difference. */
  actualQuantity: z.number(),
  /** actual − theoretical. */
  varianceQuantity: z.number(),
  /** variance ÷ theoretical × 100, one decimal; null when theoretical is 0. */
  variancePercent: z.number().nullable(),
  theoreticalValue: z.number().int().nullable(),
  varianceValue: z.number().int().nullable(),
});

/** A row of the consumption variance report. */
export type ConsumptionVarianceRow = z.infer<typeof consumptionVarianceRowSchema>;

/** Consumption variance report of the branch over a period (INV-46). */
export const consumptionVarianceSchema = z.object({
  branchId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  /** `KK-…` codes of the stock counts closed in the period. */
  countCodes: z.array(z.string()),
  rows: z.array(consumptionVarianceRowSchema),
  /** Null without `inventory.view_cost`. */
  totals: z
    .object({
      theoreticalValue: z.number().int(),
      varianceValue: z.number().int(),
    })
    .nullable(),
});

/** Consumption variance report of the branch. */
export type ConsumptionVariance = z.infer<typeof consumptionVarianceSchema>;
