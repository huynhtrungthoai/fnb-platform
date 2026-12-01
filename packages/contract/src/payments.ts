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
