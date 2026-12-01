import { z } from 'zod';

import { percentSchema } from '../branches.js';
import { priceSchema } from '../catalog/products.js';
import { localizedTextSchema } from '../localized-text.js';

/** Order types of phase 1 (12, "Loại đơn"); no table service (D-26). */
export const orderTypeSchema = z.enum(['dine_in', 'takeaway', 'delivery']);

/** An order type. */
export type OrderType = z.infer<typeof orderTypeSchema>;

/**
 * State of one item of an order (12, "Vòng đời đơn"): waiting to be sent, sent to the kitchen,
 * being made, ready, handed out, voided. Transitions live in `@fnb/pos-core` (M3-03).
 */
export const orderItemStatusSchema = z.enum([
  'pending',
  'sent',
  'preparing',
  'ready',
  'served',
  'voided',
]);

/** State of one item of an order. */
export type OrderItemStatus = z.infer<typeof orderItemStatusSchema>;

/** Largest quantity of one order line. */
export const ORDER_LINE_MAX_QUANTITY = 999;

/** Longest note on a line or an order. */
export const ORDER_NOTE_MAX_LENGTH = 200;

/** A discount on a line (POS-10) or on the whole order (POS-11): a percentage or an amount. */
export const discountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('percent'), percent: percentSchema }),
  z.object({ kind: z.literal('amount'), amount: priceSchema }),
]);

/** A discount on a line or on the whole order. */
export type Discount = z.infer<typeof discountSchema>;

/** A note: trimmed, an empty note becomes null. */
export const orderNoteSchema = z
  .string()
  .trim()
  .max(ORDER_NOTE_MAX_LENGTH)
  .nullable()
  .transform((value) => (value === null || value.length === 0 ? null : value));

/** An option chosen on a line, with the name and price at the moment of sale (snapshot). */
export const orderLineModifierSchema = z.object({
  modifierId: z.uuid(),
  groupId: z.uuid(),
  name: localizedTextSchema,
  /** Price of one unit of the option. */
  priceDelta: priceSchema,
  /** How many times the option is chosen, up to the group's `maxRepeat` (MENU-22). */
  quantity: z.number().int().min(1).max(10),
});

/** An option chosen on a line. */
export type OrderLineModifier = z.infer<typeof orderLineModifierSchema>;

/**
 * One line of an order, carrying names and prices as sold (04, data rule 8). The client makes
 * the id (UUID v7) so a line created offline keeps it after sync.
 */
export const orderLineSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  variantId: z.uuid().nullable(),
  name: localizedTextSchema,
  variantName: localizedTextSchema.nullable(),
  /** Price of one unit before options: the variant's, the product's, or the open price (POS-08). */
  unitPrice: priceSchema,
  modifiers: z.array(orderLineModifierSchema).max(50),
  quantity: z.number().int().min(1).max(ORDER_LINE_MAX_QUANTITY),
  note: orderNoteSchema,
  /** The product's own tax rate (MENU-14); null: the branch's rate. */
  taxRatePercent: percentSchema.nullable(),
  discount: discountSchema.nullable(),
  status: orderItemStatusSchema,
});

/** One line of an order. */
export type OrderLine = z.infer<typeof orderLineSchema>;
