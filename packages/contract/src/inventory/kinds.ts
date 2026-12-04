import { z } from 'zod';

/**
 * Stock quantities are kept in the ingredient's base unit with three decimals (16 "Quy tắc
 * nghiệp vụ"): `numeric(18,3)` in the database, a number with at most three decimals here.
 */
export const QUANTITY_DECIMALS = 3;

/** Average cost per base unit keeps four decimals (`numeric(18,4)`, 04 rule 5). */
export const UNIT_COST_DECIMALS = 4;

/** Largest quantity a line may carry (well inside `numeric(18,3)` and safe integers). */
export const MAX_QUANTITY = 1_000_000_000;

/** True when the number has at most `decimals` decimals (allowing for binary rounding). */
function hasDecimals(value: number, decimals: number): boolean {
  const scaled = value * 10 ** decimals;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

/** A quantity in a base or purchase unit: at most three decimals. Sign is checked by callers. */
export const quantitySchema = z
  .number()
  .min(-MAX_QUANTITY)
  .max(MAX_QUANTITY)
  .refine((value) => hasDecimals(value, QUANTITY_DECIMALS), { error: 'too_many_decimals' });

/** A quantity above zero. */
export const positiveQuantitySchema = quantitySchema.refine((value) => value > 0, {
  error: 'not_positive',
});

/** Rounds a quantity to three decimals. */
export function roundQuantity(value: number): number {
  return Math.round(value * 10 ** QUANTITY_DECIMALS) / 10 ** QUANTITY_DECIMALS;
}

/** Rounds a unit cost to four decimals. */
export function roundUnitCost(value: number): number {
  return Math.round(value * 10 ** UNIT_COST_DECIMALS) / 10 ** UNIT_COST_DECIMALS;
}

/**
 * What a stock movement records (16, INV-43): goods received, sold by recipe, written off,
 * adjusted (by hand or by a stock count), given back by a refund (D-59), or the reversal of an
 * earlier movement (INV-25).
 */
export const stockMovementKindSchema = z.enum([
  'receipt',
  'sale',
  'issue',
  'adjustment',
  'refund_return',
  'reversal',
]);

/** Kind of a stock movement. */
export type StockMovementKind = z.infer<typeof stockMovementKindSchema>;

/** Document a stock movement comes from (16: "Mỗi biến động có nguồn gốc"). */
export const stockSourceTypeSchema = z.enum([
  'goods_receipt',
  'stock_issue',
  'stock_adjustment',
  'order',
  'refund',
]);

/** Source document type of a stock movement. */
export type StockSourceType = z.infer<typeof stockSourceTypeSchema>;

/** INV-21: a goods receipt is drafted, then completed (booked); a completed one may be reversed. */
export const goodsReceiptStatusSchema = z.enum(['draft', 'completed', 'reversed']);

/** State of a goods receipt. */
export type GoodsReceiptStatus = z.infer<typeof goodsReceiptStatusSchema>;

/** INV-22: phase 1 only flags whether the supplier was paid. */
export const supplierPaymentStatusSchema = z.enum(['unpaid', 'paid']);

/** Whether a goods receipt was paid. */
export type SupplierPaymentStatus = z.infer<typeof supplierPaymentStatusSchema>;

/** Write-offs (`issue`, INV-23) and adjustments (`adjustment`, INV-24, 41) share one table. */
export const stockIssueKindSchema = z.enum(['issue', 'adjustment']);

/** Kind of a write-off or adjustment document. */
export type StockIssueKind = z.infer<typeof stockIssueKindSchema>;

/** A write-off or adjustment is booked when created and may be reversed (INV-25). */
export const stockIssueStatusSchema = z.enum(['completed', 'reversed']);

/** State of a write-off or adjustment. */
export type StockIssueStatus = z.infer<typeof stockIssueStatusSchema>;

/** INV-23: why stock is written off. */
export const stockIssueReasonSchema = z.enum(['damaged', 'expired', 'broken', 'other']);

/** Reason of a write-off. */
export type StockIssueReason = z.infer<typeof stockIssueReasonSchema>;

/** INV-40: a count is open while counting, then closed (booked) or cancelled. */
export const stockCountStatusSchema = z.enum(['open', 'closed', 'cancelled']);

/** State of a stock count. */
export type StockCountStatus = z.infer<typeof stockCountStatusSchema>;

/** What a recipe belongs to (INV-10, 11). */
export const recipeTargetTypeSchema = z.enum(['product', 'variant', 'modifier']);

/** Owner of a recipe. */
export type RecipeTargetType = z.infer<typeof recipeTargetTypeSchema>;
