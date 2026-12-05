import { z } from 'zod';

import { paginationQuerySchema } from '../pagination.js';
import { quantitySchema, stockCountStatusSchema } from './kinds.js';

/** Body of `POST /inventory/stock-counts` (INV-40): every ingredient, or some groups. */
export const createStockCountSchema = z.object({
  id: z.uuid(),
  /** Groups to count; null: every active ingredient. */
  groupIds: z.array(z.uuid()).min(1).max(50).nullable().default(null),
  note: z.string().trim().max(500).nullable().default(null),
});

/** Body of `POST /inventory/stock-counts`. */
export type CreateStockCount = z.infer<typeof createStockCountSchema>;
/** Input of `POST /inventory/stock-counts` before defaults. */
export type CreateStockCountInput = z.input<typeof createStockCountSchema>;

/**
 * Body of `POST /inventory/stock-counts/:id/counts`: counted quantities in the base unit; null
 * clears a count. Each count keeps the book quantity at the moment it is typed (16).
 */
export const recordStockCountsSchema = z.object({
  items: z
    .array(
      z.object({
        ingredientId: z.uuid(),
        countedQuantity: quantitySchema.min(0).nullable(),
      }),
    )
    .min(1)
    .max(500),
});

/** Body of `POST /inventory/stock-counts/:id/counts`. */
export type RecordStockCounts = z.infer<typeof recordStockCountsSchema>;

/** Body of `POST /inventory/stock-counts/:id/close` (INV-41). */
export const closeStockCountSchema = z.object({
  note: z.string().trim().max(500).nullable().default(null),
});

/** Body of `POST /inventory/stock-counts/:id/close`. */
export type CloseStockCount = z.infer<typeof closeStockCountSchema>;

/** A line of a stock count. `value` is null without `inventory.view_cost`. */
export const stockCountItemSchema = z.object({
  ingredientId: z.uuid(),
  /** Book quantity when the count was typed; null until counted. */
  bookQuantity: z.number().nullable(),
  countedQuantity: z.number().nullable(),
  /** counted − book; null until counted. */
  difference: z.number().nullable(),
  /** difference × average cost now (closing books it at the average then), whole VND. */
  value: z.number().int().nullable(),
  countedAt: z.iso.datetime().nullable(),
  countedBy: z.uuid().nullable(),
  /** Book quantity now. */
  currentQuantity: z.number(),
});

/** A line of a stock count. */
export type StockCountItem = z.infer<typeof stockCountItemSchema>;

/** A stock count (INV-40, 41), `KK-<branch>-<number>`. */
export const stockCountSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  code: z.string(),
  status: stockCountStatusSchema,
  groupIds: z.array(z.uuid()).nullable(),
  note: z.string().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  closedBy: z.uuid().nullable(),
  /** The `DC-…` adjustment made when closing; null when nothing differed. */
  adjustmentId: z.uuid().nullable(),
  adjustmentCode: z.string().nullable(),
  /**
   * Paid orders of the branch whose stock is not deducted yet (16: count after every POS has
   * synced and the deductions have run).
   */
  pendingDeductionCount: z.number().int(),
  items: z.array(stockCountItemSchema),
});

/** A stock count. */
export type StockCount = z.infer<typeof stockCountSchema>;

/** Query of `GET /inventory/stock-counts`. */
export const stockCountListQuerySchema = paginationQuerySchema.extend({
  status: stockCountStatusSchema.optional(),
});

/** Query of `GET /inventory/stock-counts`. */
export type StockCountListQuery = z.infer<typeof stockCountListQuerySchema>;

/** A row of the stock count list. */
export const stockCountListItemSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  status: stockCountStatusSchema,
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  itemCount: z.number().int(),
  countedCount: z.number().int(),
  adjustmentCode: z.string().nullable(),
});

/** A row of the stock count list. */
export type StockCountListItem = z.infer<typeof stockCountListItemSchema>;
