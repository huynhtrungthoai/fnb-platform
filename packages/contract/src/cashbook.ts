import { z } from 'zod';

import { isoDateSchema } from './branches.js';
import { cashAccountKindSchema, cashCategoryKindSchema, cashEntryKindSchema } from './cash.js';
import { localizedTextSchema } from './localized-text.js';

const amountSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === null || value === undefined || value === '' ? null : value));

/** A fund of a branch with its balance (CASH-22). */
export const cashAccountSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  kind: cashAccountKindSchema,
  name: z.string(),
  deviceId: z.uuid().nullable(),
  isActive: z.boolean(),
  balance: z.number().int(),
});

/** A fund of a branch. */
export type CashAccount = z.infer<typeof cashAccountSchema>;

/** Body of `POST /cash-accounts`. Drawers come with the first session of their device. */
export const createCashAccountSchema = z.object({
  kind: z.enum(['safe', 'bank']),
  name: z.string().trim().min(1).max(120),
});

/** Body of `POST /cash-accounts`. */
export type CreateCashAccount = z.infer<typeof createCashAccountSchema>;

/** Body of `PATCH /cash-accounts/:id`. */
export const updateCashAccountSchema = z
  .object({ name: z.string().trim().min(1).max(120), isActive: z.boolean() })
  .partial();

/** Body of `PATCH /cash-accounts/:id`. */
export type UpdateCashAccount = z.infer<typeof updateCashAccountSchema>;

/** A category of receipts and payments (CASH-21). `code` is set on the system's own. */
export const cashCategorySchema = z.object({
  id: z.uuid(),
  code: z.string().nullable(),
  kind: cashCategoryKindSchema,
  name: localizedTextSchema,
  sortOrder: z.number().int(),
  isActive: z.boolean(),
});

/** A category of receipts and payments. */
export type CashCategory = z.infer<typeof cashCategorySchema>;

/** Body of `POST /cash-categories`. */
export const createCashCategorySchema = z.object({
  kind: cashCategoryKindSchema,
  name: localizedTextSchema,
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});

/** Body of `POST /cash-categories`. */
export type CreateCashCategory = z.infer<typeof createCashCategorySchema>;

/** Body of `PATCH /cash-categories/:id`; `isActive: false` retires the category. */
export const updateCashCategorySchema = z
  .object({
    name: localizedTextSchema,
    sortOrder: z.number().int().min(0).max(10_000),
    isActive: z.boolean(),
  })
  .partial();

/** Body of `PATCH /cash-categories/:id`. */
export type UpdateCashCategory = z.infer<typeof updateCashCategorySchema>;

/** Kind of a voucher made on Admin (CASH-20, 23). */
export const cashVoucherKindSchema = z.enum(['receipt', 'payment', 'transfer']);

/** Kind of a voucher. */
export type CashVoucherKind = z.infer<typeof cashVoucherKindSchema>;

/**
 * Body of `POST /cash-vouchers` (CASH-20, 23): a receipt or a payment on one fund, or a transfer
 * from one fund to another. The client makes the id; it is the voucher id of the lines.
 */
export const createCashVoucherSchema = z
  .object({
    id: z.uuid(),
    kind: cashVoucherKindSchema,
    accountId: z.uuid(),
    /** Receiving fund of a transfer. */
    toAccountId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    amount: amountSchema,
    /** Required for a receipt (income) or a payment (expense). */
    categoryId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    counterparty: optionalText(120),
    note: optionalText(300),
    attachmentMediaId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
  })
  .refine((value) => value.kind !== 'transfer' || value.toAccountId !== null, {
    path: ['toAccountId'],
    error: 'A transfer needs a receiving fund',
  })
  .refine((value) => value.kind === 'transfer' || value.categoryId !== null, {
    path: ['categoryId'],
    error: 'A receipt or payment needs a category',
  });

/** Body of `POST /cash-vouchers`. */
export type CreateCashVoucher = z.infer<typeof createCashVoucherSchema>;
/** Body of `POST /cash-vouchers` before parsing. */
export type CreateCashVoucherInput = z.input<typeof createCashVoucherSchema>;

/** Body of `POST /cash-vouchers/:id/void` (CASH-26). */
export const voidCashVoucherSchema = z.object({ reason: z.string().trim().min(1).max(200) });

/** Body of `POST /cash-vouchers/:id/void`. */
export type VoidCashVoucher = z.infer<typeof voidCashVoucherSchema>;

/** One line of the cash book. */
export const cashEntrySchema = z.object({
  id: z.uuid(),
  cashAccountId: z.uuid(),
  cashSessionId: z.uuid().nullable(),
  kind: cashEntryKindSchema,
  categoryId: z.uuid().nullable(),
  amount: z.number().int(),
  voucherId: z.uuid(),
  /**
   * Code of the document the line belongs to (M3-41): the voucher (`PT`, `PC`, `CQ`, `NT`,
   * `RT`), the refund (`HT`) or the invoice number of the order for a sale or a tip.
   */
  documentCode: z.string().nullable(),
  sourceType: z.string().nullable(),
  sourceId: z.uuid().nullable(),
  counterparty: z.string().nullable(),
  note: z.string().nullable(),
  attachmentMediaId: z.uuid().nullable(),
  reversesEntryId: z.uuid().nullable(),
  /** True once a reversal line cancels it. */
  isReversed: z.boolean(),
  isOffline: z.boolean(),
  businessDate: isoDateSchema,
  occurredAt: z.iso.datetime(),
  createdBy: z.uuid().nullable(),
});

/** One line of the cash book. */
export type CashEntry = z.infer<typeof cashEntrySchema>;

/** A line of the cash book as Admin shows it, with who wrote it (BH4). */
export const cashBookEntrySchema = cashEntrySchema.extend({ createdByName: z.string().nullable() });

/** A line of the cash book as Admin shows it. */
export type CashBookEntry = z.infer<typeof cashBookEntrySchema>;

/** Query of `GET /cash-book` (CASH-25). */
export const cashBookQuerySchema = z.object({
  accountId: z.uuid(),
  from: isoDateSchema,
  to: isoDateSchema,
  categoryId: z.uuid().optional(),
});

/** Query of `GET /cash-book`. */
export type CashBookQuery = z.infer<typeof cashBookQuerySchema>;

/** The book of one fund over business days (CASH-25). */
export const cashBookSchema = z.object({
  account: cashAccountSchema,
  from: isoDateSchema,
  to: isoDateSchema,
  /** Balance before `from`. */
  openingBalance: z.number().int(),
  /** In and out of the lines shown (after the category filter). */
  totalIn: z.number().int(),
  totalOut: z.number().int(),
  /** Balance at the end of `to`, every line counted. */
  closingBalance: z.number().int(),
  entries: z.array(cashBookEntrySchema),
});

/** The book of one fund. */
export type CashBook = z.infer<typeof cashBookSchema>;
