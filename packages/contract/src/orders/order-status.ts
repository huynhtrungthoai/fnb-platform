import { z } from 'zod';

/**
 * Preparation and service of an order (D-23): draft → sent → served → completed, or voided.
 * Transitions live in `@fnb/pos-core` (M3-03).
 */
export const orderStatusSchema = z.enum(['draft', 'sent', 'served', 'completed', 'voided']);

/** Preparation and service state of an order. */
export type OrderStatus = z.infer<typeof orderStatusSchema>;

/** Payment of an order, independent of its preparation (D-23). */
export const paymentStatusSchema = z.enum([
  'unpaid',
  'partially_paid',
  'paid',
  'partially_refunded',
  'refunded',
]);

/** Payment state of an order. */
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;
