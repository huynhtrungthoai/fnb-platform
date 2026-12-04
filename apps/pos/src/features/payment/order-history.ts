import { z } from 'zod';

import { db } from '../../lib/db';
import { draftOrderSchema, localPaymentSchema } from '../sale/draft-schema';

import type { PosDatabase } from '../../lib/db';

export type { LocalPayment } from '../sale/draft-schema';

/** A refund given on the device (POS-23, M3-39). */
export const localRefundSchema = z.object({
  id: z.string(),
  /** `HT-…`: provisional until the server answers its code (M3-41). */
  code: z.string().nullable().default(null),
  amount: z.number().int(),
  isFull: z.boolean().default(false),
  /** Lines and quantities given back, with the money of each (`planRefund`). */
  items: z
    .array(z.object({ lineId: z.string(), quantity: z.number().int(), amount: z.number().int() }))
    .default([]),
  reason: z.string(),
  at: z.string(),
  byName: z.string().default(''),
  approverName: z.string().nullable().default(null),
  cashSessionId: z.string().nullable(),
});

/** A refund given on the device. */
export type LocalRefund = z.infer<typeof localRefundSchema>;

/**
 * A kitchen ticket the device made when the order was paid in full (D-63, M4-14): sent with the
 * payment so the server keeps the same split, and kept here for reprints and void tickets.
 */
export const localKitchenTicketSchema = z.object({
  id: z.string(),
  stationId: z.string(),
  itemIds: z.array(z.string()),
});

/** A kitchen ticket the device made. */
export type LocalKitchenTicket = z.infer<typeof localKitchenTicketSchema>;

/**
 * An order paid on this device, kept for the order list, reprints and the shift summary while
 * offline (POS-40, 41; 12 "Khi offline: không xem đơn của máy khác").
 */
export const localOrderSchema = draftOrderSchema.extend({
  payments: z.array(localPaymentSchema),
  refunds: z.array(localRefundSchema).default([]),
  total: z.number().int(),
  queueNumber: z.number().int().nullable(),
  queuePrefix: z.string().nullable(),
  cashierName: z.string(),
  cashSessionId: z.string().nullable(),
  businessDate: z.string(),
  paidAt: z.string(),
  reprintCount: z.number().int().default(0),
  /** Older records have none. */
  kitchenTickets: z.array(localKitchenTicketSchema).default([]),
  /** KDS-14: how often the kitchen tickets were printed again. */
  kitchenReprintCount: z.number().int().default(0),
});

/** An order paid on this device. */
export type LocalOrder = z.infer<typeof localOrderSchema>;

/** Keeps a paid order on the device. */
export async function saveLocalOrder(order: LocalOrder, database: PosDatabase = db): Promise<void> {
  await database.orders.put(order);
}

/** A paid order of this device, or null. */
export async function getLocalOrder(
  id: string,
  database: PosDatabase = db,
): Promise<LocalOrder | null> {
  const parsed = localOrderSchema.safeParse(await database.orders.get(id));
  return parsed.success ? parsed.data : null;
}

/** Paid orders of this device, newest first. */
export async function listLocalOrders(database: PosDatabase = db): Promise<LocalOrder[]> {
  const rows = await database.orders.orderBy('paidAt').reverse().toArray();
  return rows.flatMap((row) => {
    const parsed = localOrderSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Puts the code the server gave a refund on the order kept on the device (M3-41). */
export async function setRefundCode(
  orderId: string,
  refundId: string,
  code: string,
  database: PosDatabase = db,
): Promise<void> {
  const order = await getLocalOrder(orderId, database);
  if (!order?.refunds.some((refund) => refund.id === refundId)) {
    return;
  }
  await saveLocalOrder(
    {
      ...order,
      refunds: order.refunds.map((refund) =>
        refund.id === refundId ? { ...refund, code } : refund,
      ),
    },
    database,
  );
}
