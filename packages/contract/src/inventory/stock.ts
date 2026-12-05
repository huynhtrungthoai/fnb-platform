import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import { quantitySchema, stockMovementKindSchema, stockSourceTypeSchema } from './kinds.js';

/** INV-42, 44: how the stock of an ingredient stands against its minimum. */
export const stockStatusSchema = z.enum(['ok', 'low', 'out', 'negative']);

/** How the stock of an ingredient stands. */
export type StockStatus = z.infer<typeof stockStatusSchema>;

/** Status of a stock quantity against the minimum (INV-33, 44). */
export function stockStatusOf(quantity: number, minStock: number): StockStatus {
  if (quantity < 0) {
    return 'negative';
  }
  if (quantity === 0) {
    return 'out';
  }
  return quantity < minStock ? 'low' : 'ok';
}

/**
 * Stock of an ingredient at one branch (INV-42). `avgCost` and `value` are null for a caller
 * without `inventory.view_cost` there.
 */
export const stockLevelSchema = z.object({
  branchId: z.uuid(),
  quantity: z.number(),
  /** Minimum in force at the branch: its own (M6-15), else the ingredient's `minStock`. */
  minStock: z.number(),
  /** True when the branch has its own minimum. */
  isBranchMinStock: z.boolean(),
  status: stockStatusSchema,
  avgCost: z.number().nullable(),
  /** quantity × average cost, whole VND. */
  value: z.number().int().nullable(),
  lastMovementAt: z.iso.datetime().nullable(),
});

/** Stock of an ingredient at one branch. */
export type StockLevel = z.infer<typeof stockLevelSchema>;

/** One ingredient of the stock screen with its stock at the branches the caller reaches. */
export const stockRowSchema = z.object({
  ingredientId: z.uuid(),
  code: z.string(),
  name: localizedTextSchema,
  groupId: z.uuid().nullable(),
  baseUnit: localizedTextSchema,
  minStock: z.number(),
  isActive: z.boolean(),
  levels: z.array(stockLevelSchema),
});

/** One ingredient of the stock screen. */
export type StockRow = z.infer<typeof stockRowSchema>;

/** Body of `PUT /inventory/stock/min-stock`: the branch's minimum; null goes back to the default. */
export const setBranchMinStockSchema = z.object({
  ingredientId: z.uuid(),
  minStock: quantitySchema.min(0).nullable(),
});

/** Body of `PUT /inventory/stock/min-stock`. */
export type SetBranchMinStock = z.infer<typeof setBranchMinStockSchema>;

/** Minimum stock of an ingredient in force at a branch (INV-44, M6-15). */
export const branchMinStockSchema = z.object({
  ingredientId: z.uuid(),
  branchId: z.uuid(),
  minStock: z.number(),
  isBranchMinStock: z.boolean(),
});

/** Minimum stock of an ingredient at a branch. */
export type BranchMinStock = z.infer<typeof branchMinStockSchema>;

/** Query of `GET /inventory/stock`. */
export const stockQuerySchema = z.object({
  groupId: z.uuid().optional(),
  /** Only ingredients with a warning (low, out or negative) at one of the branches. */
  alertsOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  /** Limit to one branch the caller reaches; all of them otherwise. */
  branchId: z.uuid().optional(),
});

/** Query of `GET /inventory/stock`. */
export type StockQuery = z.infer<typeof stockQuerySchema>;

/** Stock value of a branch (INV-42), for `inventory.view_cost`. */
export const stockValueSchema = z.object({
  branchId: z.uuid(),
  totalValue: z.number().int(),
  ingredientCount: z.number().int(),
  lowCount: z.number().int(),
  negativeCount: z.number().int(),
});

/** Stock value of a branch. */
export type StockValue = z.infer<typeof stockValueSchema>;

/** Query of `GET /inventory/stock-card`: business days of the branch, both included. */
export const stockCardQuerySchema = z.object({
  ingredientId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  /** Mockup "Gộp dòng bán theo ngày": one sale line per business day. */
  groupSales: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

/** Query of `GET /inventory/stock-card`. */
export type StockCardQuery = z.infer<typeof stockCardQuerySchema>;

/** A line of the stock card (INV-43). Cost fields are null without `inventory.view_cost`. */
export const stockCardLineSchema = z.object({
  /** Movement id; for grouped sales, the first movement of the day. */
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  businessDate: z.iso.date(),
  kind: stockMovementKindSchema,
  sourceType: stockSourceTypeSchema,
  /** Null for grouped sales. */
  sourceId: z.uuid().nullable(),
  sourceCode: z.string().nullable(),
  /** Sale lines grouped into this one. */
  groupedCount: z.number().int(),
  note: z.string().nullable(),
  quantity: z.number(),
  unitCost: z.number().nullable(),
  value: z.number().int().nullable(),
  /** Running balance in the order of the card. */
  balance: z.number(),
  isNegative: z.boolean(),
  reversesMovementId: z.uuid().nullable(),
});

/** A line of the stock card. */
export type StockCardLine = z.infer<typeof stockCardLineSchema>;

/** Stock card of an ingredient at the branch (INV-43). */
export const stockCardSchema = z.object({
  ingredientId: z.uuid(),
  branchId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  openingQuantity: z.number(),
  lines: z.array(stockCardLineSchema),
  totalIn: z.number(),
  totalOut: z.number(),
  closingQuantity: z.number(),
  /** Stock and average cost now. */
  currentQuantity: z.number(),
  currentAvgCost: z.number().nullable(),
});

/** Stock card of an ingredient. */
export type StockCard = z.infer<typeof stockCardSchema>;
