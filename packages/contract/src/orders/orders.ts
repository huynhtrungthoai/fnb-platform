import { z } from 'zod';

import { isoDateSchema } from '../branches.js';
import { localizedTextSchema } from '../localized-text.js';
import { paginationQuerySchema } from '../pagination.js';
import { orderEventTypeSchema, reasonKindSchema } from './order-events.js';
import {
  discountSchema,
  ORDER_NOTE_MAX_LENGTH,
  orderLineSchema,
  orderNoteSchema,
  orderTypeSchema,
} from './order-lines.js';
import { orderStatusSchema, paymentStatusSchema } from './order-status.js';
import { surchargeSchema } from './pricing.js';

/** Most lines on one order. */
export const ORDER_MAX_LINES = 200;
/** Most surcharges on one order. */
export const ORDER_MAX_SURCHARGES = 20;

/** A whole VND amount that may exceed one price (an order total). */
export const moneyAmountSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === null || value === undefined || value === '' ? null : value));

/**
 * What the POS sends for the editable part of an order (POS-01 → 08): the cart as the device
 * priced it. Lines carry their snapshot; the server rebuilds them from the menu and recomputes
 * the totals with `@fnb/pos-core` (12, "Kiểm chứng ở server"). Discounts are set through their
 * own endpoints (M3-09); the `discount` of a line sent here is ignored.
 */
export const orderDraftSchema = z.object({
  orderType: orderTypeSchema,
  lines: z.array(orderLineSchema).max(ORDER_MAX_LINES),
  note: orderNoteSchema.default(null),
  customerName: optionalText(120),
  /** POS-06: kept on the order in phase 1; the customer table comes in phase 3. */
  customerPhone: optionalText(30),
  deliveryAddress: optionalText(300),
  /** POS-07. */
  guestCount: z
    .number()
    .int()
    .min(1)
    .max(999)
    .nullish()
    .transform((value) => value ?? null),
  surcharges: z.array(surchargeSchema).max(ORDER_MAX_SURCHARGES).default([]),
  /** Menu version the device priced with. */
  catalogVersion: z.number().int().min(0),
  /** `CALC_VERSION` of the device's `pos-core`. */
  calcVersion: z.number().int().min(1),
  /** Total the device computed; online, a different server total refuses the change. */
  clientTotal: moneyAmountSchema,
});

/** The editable part of an order. */
export type OrderDraft = z.infer<typeof orderDraftSchema>;
/** The editable part of an order before parsing. */
export type OrderDraftInput = z.input<typeof orderDraftSchema>;

/** Digits of the running number of an invoice (SYNC-06). */
export const INVOICE_NUMBER_DIGITS = 6;

/**
 * An invoice number: the device code and a running number of the device, `Q1-P02-000123`
 * (04 "Offline POS"). The device counts by itself, offline included.
 */
export const INVOICE_NUMBER_PATTERN = /^([A-Z0-9]{2,6}-[PHK]\d{2,})-(\d{6})$/;

/** Builds an invoice number from a device code and its running number. */
export function formatInvoiceNumber(deviceCode: string, number: number): string {
  return `${deviceCode}-${String(number).padStart(INVOICE_NUMBER_DIGITS, '0')}`;
}

/** Device code and running number of an invoice number, or null when it is not one. */
export function parseInvoiceNumber(value: string): { deviceCode: string; number: number } | null {
  const match = INVOICE_NUMBER_PATTERN.exec(value);
  const number = Number(match?.[2] ?? '0');
  return match?.[1] && number > 0 ? { deviceCode: match[1], number } : null;
}

/** Body of `POST /orders`. The POS makes the id (UUID v7) and the invoice number (SYNC-06). */
export const createOrderSchema = orderDraftSchema.extend({
  id: z.uuid(),
  invoiceNumber: z.string().trim().min(1).max(40),
});

/** Body of `POST /orders`. */
export type CreateOrder = z.infer<typeof createOrderSchema>;
/** Body of `POST /orders` before parsing. */
export type CreateOrderInput = z.input<typeof createOrderSchema>;

/** Body of `PUT /orders/:id`: replaces the cart of a draft, unpaid order. */
export const updateOrderSchema = orderDraftSchema;

/** Body of `PUT /orders/:id`. */
export type UpdateOrder = z.infer<typeof updateOrderSchema>;

/** A line of a stored order: the sold line plus its money and refunds. */
export const orderItemSchema = orderLineSchema.extend({
  discountReason: z.string().nullable(),
  sortOrder: z.number().int(),
  gross: z.number().int(),
  itemDiscount: z.number().int(),
  /** What the customer pays for the line; the base of a partial refund (POS-23). */
  lineTotal: z.number().int(),
  refundedQuantity: z.number().int(),
  refundedAmount: z.number().int(),
  voidReason: z.string().nullable(),
});

/** A line of a stored order. */
export type OrderItem = z.infer<typeof orderItemSchema>;

/** A surcharge as stored, with its VAT. */
export const orderSurchargeSchema = surchargeSchema.extend({ tax: z.number().int() });

/** A stored order (12). */
export const orderSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  deviceId: z.uuid().nullable(),
  cashSessionId: z.uuid().nullable(),
  invoiceNumber: z.string(),
  /** Call number shown to the customer (POS-09); `queuePrefix` is set when issued offline. */
  queueNumber: z.number().int().nullable(),
  queuePrefix: z.string().nullable(),
  orderType: orderTypeSchema,
  status: orderStatusSchema,
  paymentStatus: paymentStatusSchema,
  businessDate: isoDateSchema,
  occurredAt: z.iso.datetime(),
  catalogVersion: z.number().int(),
  calcVersion: z.number().int(),
  customerName: z.string().nullable(),
  customerPhone: z.string().nullable(),
  deliveryAddress: z.string().nullable(),
  guestCount: z.number().int().nullable(),
  note: z.string().nullable(),
  orderDiscount: discountSchema.nullable(),
  orderDiscountReason: z.string().nullable(),
  itemsGross: z.number().int(),
  itemDiscount: z.number().int(),
  subtotal: z.number().int(),
  promotionDiscount: z.number().int(),
  orderDiscountAmount: z.number().int(),
  serviceCharge: z.number().int(),
  surchargeTotal: z.number().int(),
  taxTotal: z.number().int(),
  taxes: z.array(
    z.object({
      ratePercent: z.number(),
      taxableAmount: z.number().int(),
      amount: z.number().int(),
    }),
  ),
  /** What the customer owes. On a flagged offline order, the number the device printed. */
  total: z.number().int(),
  /** The server's own total; differs from `total` only on flagged offline orders. */
  computedTotal: z.number().int(),
  paidAmount: z.number().int(),
  refundedAmount: z.number().int(),
  tipAmount: z.number().int(),
  roundingAmount: z.number().int(),
  isOffline: z.boolean(),
  /** Data problems of offline commands, for review (RPT-34). */
  flags: z.array(z.string()),
  lines: z.array(orderItemSchema),
  surcharges: z.array(orderSurchargeSchema),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
  voidedAt: z.iso.datetime().nullable(),
  voidReason: z.string().nullable(),
});

/** A stored order. */
export type Order = z.infer<typeof orderSchema>;

/** One row of the order list (POS-40), without its lines. */
export const orderSummarySchema = orderSchema.omit({ lines: true, surcharges: true, taxes: true });

/** One row of the order list. */
export type OrderSummary = z.infer<typeof orderSummarySchema>;

/** One row of `GET /orders`: the summary with who sold it and on which device (Admin BH1). */
export const orderListItemSchema = orderSummarySchema.extend({
  createdByName: z.string().nullable(),
  deviceCode: z.string().nullable(),
});

/** One row of `GET /orders`. */
export type OrderListItem = z.infer<typeof orderListItemSchema>;

/** Query of `GET /orders/day-summary` (Admin BH1): one business day of the working branch. */
export const orderDaySummaryQuerySchema = z.object({ businessDate: isoDateSchema });

/** Query of `GET /orders/day-summary`. */
export type OrderDaySummaryQuery = z.infer<typeof orderDaySummaryQuerySchema>;

/** Key figures of one business day (Admin BH1 stat cards). */
export const orderDaySummarySchema = z.object({
  businessDate: isoDateSchema,
  /** Orders with money taken. */
  paidOrders: z.number().int(),
  /** Money kept: paid minus refunded, tips and rounding excluded. */
  collected: z.number().int(),
  /** Paid orders still at the kitchen (`sent`). */
  inKitchen: z.number().int(),
  /** Orders voided with a reason (POS-22); discarded drafts are not counted. */
  voided: z.number().int(),
  /** Orders with a refund, in full or in part. */
  refunded: z.number().int(),
});

/** Key figures of one business day. */
export type OrderDaySummary = z.infer<typeof orderDaySummarySchema>;

/** One entry of an order's history (`GET /orders/:id/events`), with names to show. */
export const orderEventSchema = z.object({
  id: z.uuid(),
  type: orderEventTypeSchema,
  actorUserId: z.uuid().nullable(),
  actorName: z.string().nullable(),
  approverUserId: z.uuid().nullable(),
  approverName: z.string().nullable(),
  deviceId: z.uuid().nullable(),
  reason: z.string().nullable(),
  data: z.record(z.string(), z.unknown()).nullable(),
  isOffline: z.boolean(),
  occurredAt: z.iso.datetime(),
});

/** One entry of an order's history. */
export type OrderEvent = z.infer<typeof orderEventSchema>;

/** Query of `GET /orders` (POS-40): the branch comes from `X-Branch-Id`. */
export const orderListQuerySchema = paginationQuerySchema.extend({
  businessDate: isoDateSchema.optional(),
  status: orderStatusSchema.optional(),
  paymentStatus: paymentStatusSchema.optional(),
  orderType: orderTypeSchema.optional(),
  cashSessionId: z.uuid().optional(),
  deviceId: z.uuid().optional(),
  /** Invoice number, call number or customer phone, or part of one. */
  search: z.string().trim().max(40).optional(),
});

/** Query of `GET /orders`. */
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

/** Longest reason typed for a void, discount or refund. */
export const REASON_MAX_LENGTH = ORDER_NOTE_MAX_LENGTH;

/** A reason typed or picked for a void, a discount or a refund (POS-24). */
export const reasonInputSchema = z.object({
  reason: z.string().trim().min(1).max(REASON_MAX_LENGTH),
  /** The configured reason picked, if any; `reason` keeps its text as shown. */
  reasonId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});

/**
 * Body of `PUT /orders/:id/items/:itemId/discount` (POS-10) and `PUT /orders/:id/discount`
 * (POS-11). `discount: null` removes it and needs no reason. `clientTotal`, when sent, is checked
 * like on `PUT /orders/:id`.
 */
export const setDiscountSchema = z
  .object({
    discount: discountSchema.nullable(),
    reason: z.string().trim().max(REASON_MAX_LENGTH).nullish(),
    reasonId: z.uuid().nullish(),
    clientTotal: moneyAmountSchema.optional(),
  })
  .transform((value) => ({
    discount: value.discount,
    reason: value.reason ?? null,
    reasonId: value.reasonId ?? null,
    clientTotal: value.clientTotal,
  }))
  .refine((value) => value.discount === null || (value.reason?.length ?? 0) > 0, {
    path: ['reason'],
    error: 'A discount needs a reason',
  });

/** Body of the discount endpoints. */
export type SetDiscount = z.infer<typeof setDiscountSchema>;

/** Body of `POST /orders/:id/items/:itemId/void` (POS-21) and `POST /orders/:id/void` (POS-22). */
export const voidSchema = reasonInputSchema;

/** Body of the void endpoints. */
export type VoidInput = z.infer<typeof voidSchema>;

/** A configured reason (POS-24). */
export const orderReasonSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid().nullable(),
  kind: reasonKindSchema,
  name: localizedTextSchema,
  sortOrder: z.number().int(),
  /**
   * D-68, refund reasons only: a refund with this reason gives back to stock, automatically, what
   * the kitchen had not made. Defaults to false (snapshots saved before it was added).
   */
  returnsToStock: z.boolean().default(false),
});

/** A configured reason. */
export type OrderReason = z.infer<typeof orderReasonSchema>;

/** Body of `POST /order-reasons` (POS-24, M3-29): a reason for every branch or for one. */
export const createOrderReasonSchema = z.object({
  kind: reasonKindSchema,
  name: localizedTextSchema,
  /** D-68: refund reasons only; ignored (false) for other kinds. */
  returnsToStock: z.boolean().default(false),
  /** Null: every branch. */
  branchId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});

/** Body of `POST /order-reasons`. */
export type CreateOrderReason = z.infer<typeof createOrderReasonSchema>;
/** Body of `POST /order-reasons` before parsing. */
export type CreateOrderReasonInput = z.input<typeof createOrderReasonSchema>;

/** Body of `PATCH /order-reasons/:id`. */
export const updateOrderReasonSchema = z
  .object({
    name: localizedTextSchema,
    sortOrder: z.number().int().min(0).max(10_000),
    /** D-68: refund reasons only. */
    returnsToStock: z.boolean(),
  })
  .partial();

/** Body of `PATCH /order-reasons/:id`. */
export type UpdateOrderReason = z.infer<typeof updateOrderReasonSchema>;

/** Query of `GET /order-reasons`. */
/** Query of `GET /order-reasons`. */
export const orderReasonQuerySchema = z.object({ kind: reasonKindSchema.optional() });

/** Query of `GET /order-reasons`. */
export type OrderReasonQuery = z.infer<typeof orderReasonQuerySchema>;
