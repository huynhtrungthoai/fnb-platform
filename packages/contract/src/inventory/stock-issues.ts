import { z } from 'zod';

import { paginationQuerySchema } from '../pagination.js';
import {
  goodsReceiptStatusSchema,
  positiveQuantitySchema,
  quantitySchema,
  stockIssueKindSchema,
  stockIssueReasonSchema,
  stockIssueStatusSchema,
  supplierPaymentStatusSchema,
} from './kinds.js';

/** Most lines on one write-off or adjustment. */
export const MAX_ISSUE_LINES = 200;

const lineNote = z.string().trim().max(200).nullable().default(null);

/** Body of `POST /inventory/stock-issues` (INV-23): booked at once, at the average cost. */
export const createStockIssueSchema = z.object({
  id: z.uuid(),
  reason: stockIssueReasonSchema,
  note: z.string().trim().max(500).nullable().default(null),
  lines: z
    .array(z.object({ ingredientId: z.uuid(), quantity: positiveQuantitySchema, note: lineNote }))
    .min(1)
    .max(MAX_ISSUE_LINES),
});

/** Body of `POST /inventory/stock-issues`. */
export type CreateStockIssue = z.infer<typeof createStockIssueSchema>;
/** Input of `POST /inventory/stock-issues` before defaults. */
export type CreateStockIssueInput = z.input<typeof createStockIssueSchema>;

/** Body of `POST /inventory/stock-adjustments` (INV-24): signed changes, a reason is required. */
export const createStockAdjustmentSchema = z.object({
  id: z.uuid(),
  note: z.string().trim().min(1).max(500),
  lines: z
    .array(
      z.object({
        ingredientId: z.uuid(),
        quantity: quantitySchema.refine((value) => value !== 0, { error: 'zero' }),
        note: lineNote,
      }),
    )
    .min(1)
    .max(MAX_ISSUE_LINES),
});

/** Body of `POST /inventory/stock-adjustments`. */
export type CreateStockAdjustment = z.infer<typeof createStockAdjustmentSchema>;
/** Input of `POST /inventory/stock-adjustments` before defaults. */
export type CreateStockAdjustmentInput = z.input<typeof createStockAdjustmentSchema>;

/**
 * A write-off (`XH-…`) or adjustment (`DC-…`). Line quantities: taken out (> 0) on a write-off,
 * signed change on an adjustment. Costs are null without `inventory.view_cost`.
 */
export const stockIssueSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  warehouseId: z.uuid(),
  kind: stockIssueKindSchema,
  code: z.string(),
  status: stockIssueStatusSchema,
  reason: stockIssueReasonSchema.nullable(),
  note: z.string().nullable(),
  /** The stock count it closed (INV-41). */
  stockCountId: z.uuid().nullable(),
  /** Signed value booked, whole VND. */
  totalValue: z.number().int().nullable(),
  occurredAt: z.iso.datetime(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  reversedAt: z.iso.datetime().nullable(),
  reverseReason: z.string().nullable(),
  lines: z.array(
    z.object({
      id: z.uuid(),
      ingredientId: z.uuid(),
      quantity: z.number(),
      unitCost: z.number().nullable(),
      value: z.number().int().nullable(),
      note: z.string().nullable(),
    }),
  ),
});

/** A write-off or adjustment. */
export type StockIssue = z.infer<typeof stockIssueSchema>;

/** Type of a stock document in the list of the "Phiếu kho" screen. */
export const stockDocumentTypeSchema = z.enum(['goods_receipt', 'issue', 'adjustment']);

/** Type of a stock document. */
export type StockDocumentType = z.infer<typeof stockDocumentTypeSchema>;

/** Query of `GET /inventory/documents`: business days of the branch, both included. */
export const stockDocumentListQuerySchema = paginationQuerySchema.extend({
  type: stockDocumentTypeSchema.optional(),
  status: z.enum(['draft', 'completed', 'reversed']).optional(),
  /** Completed goods receipts not paid yet (mockup "Chưa trả nhà cung cấp"). */
  unpaidOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

/** Query of `GET /inventory/documents`. */
export type StockDocumentListQuery = z.infer<typeof stockDocumentListQuerySchema>;

/** A row of the stock document list. `value` is null where the caller may not see money. */
export const stockDocumentSchema = z.object({
  id: z.uuid(),
  type: stockDocumentTypeSchema,
  code: z.string(),
  status: z.union([goodsReceiptStatusSchema, stockIssueStatusSchema]),
  paymentStatus: supplierPaymentStatusSchema.nullable(),
  supplierName: z.string().nullable(),
  reason: stockIssueReasonSchema.nullable(),
  note: z.string().nullable(),
  value: z.number().int().nullable(),
  createdBy: z.uuid().nullable(),
  createdByName: z.string().nullable(),
  /** When the goods came in, or when the write-off or adjustment was booked. */
  occurredAt: z.iso.datetime(),
});

/** A row of the stock document list. */
export type StockDocument = z.infer<typeof stockDocumentSchema>;
