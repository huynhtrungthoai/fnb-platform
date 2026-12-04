import { z } from 'zod';

import { deviceKitchenTicketSchema } from './kitchen.js';

/**
 * Payment methods (PAY-01). Cash and QR transfer are handled by the system; card, e-wallet and
 * plain transfer are recorded by hand. `qr` needs the gateway of M5.
 */
export const paymentMethodSchema = z.enum([
  'cash',
  'qr',
  'bank_transfer',
  'card',
  'ewallet',
  'other',
]);

/** A payment method. */
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** Every payment method, in display order. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = paymentMethodSchema.options;

/** Most characters of a payment reference (card slip, transfer note). */
const REFERENCE_MAX_LENGTH = 120;

const amountSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/**
 * Body of `POST /orders/:id/payments` (PAY-01 → 05, POS-30, 31): one payment of an order; an
 * order takes several, by several methods, and may be paid in part (PAY-04). The POS makes the
 * id, which makes a retry harmless.
 */
export const createPaymentSchema = z.object({
  id: z.uuid(),
  method: paymentMethodSchema,
  /** What counts towards the order; at most what is still due. */
  amount: amountSchema.refine((value) => value > 0),
  /** Cash handed over (POS-30); the change is `tendered − amount − rounding − tip`. Cash only. */
  tendered: amountSchema.nullish().transform((value) => value ?? null),
  /** PAY-05: kept apart from revenue. */
  tipAmount: amountSchema.default(0),
  /**
   * POS-15, D-46: what the cash payment that settles the order adds by rounding up to the
   * branch step (`cashPaymentRounding` of `@fnb/pos-core`). 0 for other methods and for cash
   * that does not settle the order; the server checks it.
   */
  roundingAmount: amountSchema.default(0),
  reference: z
    .string()
    .trim()
    .max(REFERENCE_MAX_LENGTH)
    .nullish()
    .transform((value) => (value === null || value === undefined || value === '' ? null : value)),
  /**
   * The kitchen tickets the POS printed when this payment settled the order (D-63, M4-08);
   * null: the server splits the order itself with the branch routing.
   */
  kitchenTickets: z
    .array(deviceKitchenTicketSchema)
    .max(50)
    .nullish()
    .transform((value) => value ?? null),
});

/** Body of `POST /orders/:id/payments`. */
export type CreatePayment = z.infer<typeof createPaymentSchema>;
/** Body of `POST /orders/:id/payments` before parsing. */
export type CreatePaymentInput = z.input<typeof createPaymentSchema>;

/** A payment as stored. */
export const paymentSchema = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  branchId: z.uuid(),
  deviceId: z.uuid().nullable(),
  cashSessionId: z.uuid().nullable(),
  method: paymentMethodSchema,
  amount: z.number().int(),
  tendered: z.number().int().nullable(),
  changeAmount: z.number().int(),
  tipAmount: z.number().int(),
  roundingAmount: z.number().int(),
  reference: z.string().nullable(),
  /** A transfer recorded by hand, not matched with the bank yet. */
  isUnreconciled: z.boolean(),
  isOffline: z.boolean(),
  businessDate: z.iso.date(),
  occurredAt: z.iso.datetime(),
  createdBy: z.uuid().nullable(),
});

/** A payment as stored. */
export type Payment = z.infer<typeof paymentSchema>;

/** One line of a partial refund: how many of it go back (PAY-22). */
export const refundItemInputSchema = z.object({
  itemId: z.uuid(),
  quantity: z.number().int().min(1).max(999),
});

/**
 * Body of `POST /orders/:id/refunds` (POS-23, PAY-20, 22). `items: null` gives back everything
 * still paid; a list gives back those lines, each at its share of the order (12, "Hoàn một
 * phần"). Phase 1 refunds in cash from the drawer; transfer refunds (PAY-21) come with M5.
 */
export const createRefundSchema = z.object({
  id: z.uuid(),
  method: z.literal('cash').default('cash'),
  items: z.array(refundItemInputSchema).min(1).max(200).nullable(),
  reason: z.string().trim().min(1).max(200),
  reasonId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
  /** POS-23: put the stock back; applied by inventory (M6). */
  returnToStock: z.boolean().default(false),
});

/** Body of `POST /orders/:id/refunds`. */
export type CreateRefund = z.infer<typeof createRefundSchema>;
/** Body of `POST /orders/:id/refunds` before parsing. */
export type CreateRefundInput = z.input<typeof createRefundSchema>;

/** A refund as stored. */
export const refundSchema = z.object({
  id: z.uuid(),
  /** `HT-<branch code>-<number>`, given by the server (M3-41). */
  code: z.string(),
  /** Code the device showed and printed before it synced (`HT-<device code>-<seq>`), or null. */
  provisionalCode: z.string().nullable(),
  orderId: z.uuid(),
  cashSessionId: z.uuid().nullable(),
  method: paymentMethodSchema,
  amount: z.number().int(),
  isFull: z.boolean(),
  reason: z.string(),
  returnToStock: z.boolean(),
  approvedBy: z.uuid().nullable(),
  isOffline: z.boolean(),
  items: z.array(
    z.object({ itemId: z.uuid(), quantity: z.number().int(), amount: z.number().int() }),
  ),
  businessDate: z.iso.date(),
  occurredAt: z.iso.datetime(),
  createdBy: z.uuid().nullable(),
});

/** A refund as stored. */
export type Refund = z.infer<typeof refundSchema>;

/**
 * Flags of a refund that a manager must check (D-65, D-66): recorded above what was left, or
 * after the server had rejected it while the device gave the cash.
 */
export const REFUND_FLAG_CODES = [
  'REFUND_EXCEEDS_PAID',
  'REFUND_QUANTITY_INVALID',
  'NOTHING_TO_REFUND',
  'REFUND_AFTER_REJECT',
] as const;

/** A flag of a refund to check. */
export type RefundFlagCode = (typeof REFUND_FLAG_CODES)[number];

/** True for a flag that marks a refund to check. */
export function isRefundFlagCode(code: string): code is RefundFlagCode {
  return (REFUND_FLAG_CODES as readonly string[]).includes(code);
}

/** A flagged refund as Admin lists it (D-66): code, order invoice number, money and flags. */
export const flaggedRefundSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  orderId: z.uuid(),
  invoiceNumber: z.string(),
  amount: z.number().int(),
  cashSessionId: z.uuid().nullable(),
  flags: z.array(z.string()),
});

/** A flagged refund. */
export type FlaggedRefund = z.infer<typeof flaggedRefundSchema>;

/** A payment method as one branch takes it (PAY-01, 02; `branch_payment_methods`, M3-29). */
export const branchPaymentMethodSchema = z.object({
  method: paymentMethodSchema,
  isEnabled: z.boolean(),
  /** Fund the money of this method is written to; null: the default (15 "Sổ quỹ"). Cash always goes to the drawer of the session. */
  cashAccountId: z.uuid().nullable(),
});

/** A payment method at a branch. */
export type BranchPaymentMethod = z.infer<typeof branchPaymentMethodSchema>;

/** Body of `PUT /payment-methods/:method` (M3-29). */
export const updateBranchPaymentMethodSchema = z.object({
  isEnabled: z.boolean(),
  cashAccountId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});

/** Body of `PUT /payment-methods/:method`. */
export type UpdateBranchPaymentMethod = z.infer<typeof updateBranchPaymentMethodSchema>;
