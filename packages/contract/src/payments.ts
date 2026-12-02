import { z } from 'zod';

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
  /** Cash handed over (POS-30); the change is `tendered − amount − tip`. Cash only. */
  tendered: amountSchema.nullish().transform((value) => value ?? null),
  /** PAY-05: kept apart from revenue. */
  tipAmount: amountSchema.default(0),
  reference: z
    .string()
    .trim()
    .max(REFERENCE_MAX_LENGTH)
    .nullish()
    .transform((value) => (value === null || value === undefined || value === '' ? null : value)),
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
