import { z } from 'zod';

/**
 * What happened to an order, one row per change in `order_events` (12, "Dữ liệu chính"). The
 * history is append-only; sensitive changes carry the approver and the reason.
 */
export const orderEventTypeSchema = z.enum([
  'created',
  'updated',
  'discount_item',
  'discount_order',
  'void_item',
  'voided',
  'discarded',
  'payment',
  'refund',
  'sent_to_kitchen',
  'carried_over',
  'offline_adjustment',
  'printed',
  'reprinted',
]);

/** What happened to an order. */
export type OrderEventType = z.infer<typeof orderEventTypeSchema>;

/** What a configured reason is for (POS-24): voids, discounts or refunds. */
export const reasonKindSchema = z.enum(['void', 'discount', 'refund']);

/** What a configured reason is for. */
export type ReasonKind = z.infer<typeof reasonKindSchema>;
