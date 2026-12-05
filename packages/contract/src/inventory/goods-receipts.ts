import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import {
  goodsReceiptStatusSchema,
  positiveQuantitySchema,
  supplierPaymentStatusSchema,
} from './kinds.js';

/** Most lines on one goods receipt. */
export const MAX_RECEIPT_LINES = 200;

const moneySchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/** A line as typed (INV-20): purchase unit (null = base unit), quantity, price, discount. */
export const goodsReceiptLineInputSchema = z.object({
  ingredientId: z.uuid(),
  unitId: z.uuid().nullable().default(null),
  quantity: positiveQuantitySchema,
  /** Price of one purchase unit, whole VND. */
  unitPrice: moneySchema,
  /** Discount on the line, whole VND. */
  discount: moneySchema.default(0),
});

/** A line as typed. */
export type GoodsReceiptLineInput = z.infer<typeof goodsReceiptLineInputSchema>;

const receiptFields = {
  supplierId: z.uuid().nullable().default(null),
  supplierInvoiceNumber: z.string().trim().max(60).nullable().default(null),
  invoiceMediaId: z.uuid().nullable().default(null),
  /** When the goods came in; now when left out. */
  receivedAt: z.iso.datetime().optional(),
  note: z.string().trim().max(500).nullable().default(null),
  lines: z.array(goodsReceiptLineInputSchema).max(MAX_RECEIPT_LINES).default([]),
};

/** Body of `POST /inventory/goods-receipts`: a draft; the id comes from the client. */
export const createGoodsReceiptSchema = z.object({ id: z.uuid(), ...receiptFields });

/** Body of `POST /inventory/goods-receipts`. */
export type CreateGoodsReceipt = z.infer<typeof createGoodsReceiptSchema>;
/** Input of `POST /inventory/goods-receipts` before defaults. */
export type CreateGoodsReceiptInput = z.input<typeof createGoodsReceiptSchema>;

/** Body of `PATCH /inventory/goods-receipts/:id` (drafts only); `lines` replaces every line. */
export const updateGoodsReceiptSchema = z.object({
  supplierId: z.uuid().nullable().optional(),
  supplierInvoiceNumber: z.string().trim().max(60).nullable().optional(),
  invoiceMediaId: z.uuid().nullable().optional(),
  receivedAt: z.iso.datetime().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  lines: z.array(goodsReceiptLineInputSchema).max(MAX_RECEIPT_LINES).optional(),
});

/** Body of `PATCH /inventory/goods-receipts/:id`. */
export type UpdateGoodsReceipt = z.infer<typeof updateGoodsReceiptSchema>;

/** INV-22: pay the supplier now from a fund (safe or bank) of the branch. */
export const supplierPaymentInputSchema = z.object({
  accountId: z.uuid(),
  note: z.string().trim().max(300).nullable().default(null),
});

/** Paying a supplier from a fund. */
export type SupplierPaymentInput = z.infer<typeof supplierPaymentInputSchema>;

/**
 * A fund a supplier can be paid from (D-67): an active safe or bank account of the branch, for
 * `inventory.receive` without `cashbook.view` (no balance).
 */
export const supplierPaymentAccountSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['safe', 'bank']),
  name: z.string(),
});

/** A fund a supplier can be paid from. */
export type SupplierPaymentAccount = z.infer<typeof supplierPaymentAccountSchema>;

/** Body of `POST /inventory/goods-receipts/:id/complete`: pay now, or leave unpaid (null). */
export const completeGoodsReceiptSchema = z.object({
  payment: supplierPaymentInputSchema.nullable().default(null),
});

/** Body of `POST /inventory/goods-receipts/:id/complete`. */
export type CompleteGoodsReceipt = z.infer<typeof completeGoodsReceiptSchema>;

/** Body of a reversal (INV-25): why. */
export const reverseStockDocumentSchema = z.object({
  reason: z.string().trim().min(1).max(300),
});

/** Body of a reversal. */
export type ReverseStockDocument = z.infer<typeof reverseStockDocumentSchema>;

/**
 * A line of a goods receipt. Money fields are null for a caller with neither
 * `inventory.receive` nor `inventory.view_cost` at the branch.
 */
export const goodsReceiptLineSchema = z.object({
  id: z.uuid(),
  ingredientId: z.uuid(),
  unitId: z.uuid().nullable(),
  unitName: localizedTextSchema,
  unitFactor: z.number(),
  quantity: z.number(),
  /** quantity × factor, in the base unit. */
  baseQuantity: z.number(),
  unitPrice: z.number().int().nullable(),
  discount: z.number().int().nullable(),
  lineTotal: z.number().int().nullable(),
});

/** A line of a goods receipt. */
export type GoodsReceiptLine = z.infer<typeof goodsReceiptLineSchema>;

/** A goods receipt (INV-20 → 22), `PN-<branch>-<number>`. */
export const goodsReceiptSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  warehouseId: z.uuid(),
  code: z.string(),
  supplierId: z.uuid().nullable(),
  supplierName: z.string().nullable(),
  supplierInvoiceNumber: z.string().nullable(),
  invoiceMediaId: z.uuid().nullable(),
  receivedAt: z.iso.datetime(),
  status: goodsReceiptStatusSchema,
  total: z.number().int().nullable(),
  note: z.string().nullable(),
  paymentStatus: supplierPaymentStatusSchema,
  paidAccountId: z.uuid().nullable(),
  /** `PC-…` of the cash book payment. */
  cashVoucherCode: z.string().nullable(),
  paidAt: z.iso.datetime().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  completedBy: z.uuid().nullable(),
  reversedAt: z.iso.datetime().nullable(),
  reverseReason: z.string().nullable(),
  lines: z.array(goodsReceiptLineSchema),
});

/** A goods receipt. */
export type GoodsReceipt = z.infer<typeof goodsReceiptSchema>;
