import { z } from 'zod';

import {
  discountSchema,
  orderLineSchema,
  orderNoteSchema,
  orderTypeSchema,
  surchargeSchema,
} from '@fnb/contract';

/** A discount with why it was given and who approved it on the device (POS-10, 11, 06 section 6). */
export const appliedDiscountSchema = z.object({
  discount: discountSchema,
  reason: z.string(),
  reasonId: z.string().nullable(),
  approverUserId: z.string().nullable(),
});

/** A discount with its reason and approver. */
export type AppliedDiscount = z.infer<typeof appliedDiscountSchema>;

/** A payment taken on the device (PAY-01 → 04). */
export const localPaymentSchema = z.object({
  id: z.string(),
  method: z.enum(['cash', 'qr', 'bank_transfer', 'card', 'ewallet', 'other']),
  amount: z.number().int(),
  tendered: z.number().int().nullable(),
  change: z.number().int(),
  roundingAmount: z.number().int(),
  /** PAY-05: tip given with the payment, outside the order total; 0 for older records. */
  tipAmount: z.number().int().min(0).default(0),
  reference: z.string().nullable(),
  at: z.string(),
  cashSessionId: z.string().nullable(),
});

/** A payment taken on the device. */
export type LocalPayment = z.infer<typeof localPaymentSchema>;

/** What the server already holds of an order, to send only what changed (SYNC-03). */
export const syncedOrderSchema = z.object({
  /** Signature of the cart part last sent with `order.create` or `order.update`. */
  signature: z.string(),
  lineDiscounts: z.record(z.string(), discountSchema.nullable()),
  orderDiscount: discountSchema.nullable(),
});

/** What the server already holds of an order. */
export type SyncedOrder = z.infer<typeof syncedOrderSchema>;

/** An order being built on the device (POS-01 → 08); parked drafts are stored as is (POS-05). */
export const draftOrderSchema = z.object({
  id: z.string(),
  orderType: orderTypeSchema,
  cart: z.object({ lines: z.array(orderLineSchema), note: orderNoteSchema }),
  /** Given when the order is first sent to the server (SYNC-06). */
  invoiceNumber: z.string().nullable(),
  customerName: z.string().nullable(),
  customerPhone: z.string().nullable(),
  deliveryAddress: z.string().nullable(),
  guestCount: z.number().int().nullable(),
  surcharges: z.array(surchargeSchema),
  /** Line discounts' reasons and approvers by line id; the amount sits on the line. */
  lineDiscounts: z.record(z.string(), appliedDiscountSchema),
  orderDiscount: appliedDiscountSchema.nullable(),
  synced: syncedOrderSchema.nullable(),
  /** Part payments (POS-31); once one is taken the cart is locked (12: paid orders are not edited). */
  payments: z.array(localPaymentSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** An order being built on the device. */
export type DraftOrder = z.infer<typeof draftOrderSchema>;
