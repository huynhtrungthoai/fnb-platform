import { z } from 'zod';

import { db } from '../../lib/db';
import { draftOrderSchema, localPaymentSchema } from '../sale/draft-schema';

import type { PosDatabase } from '../../lib/db';

export type { LocalPayment } from '../sale/draft-schema';

/** A refund given on the device (M3-22). */
export const localRefundSchema = z.object({
  id: z.string(),
  amount: z.number().int(),
  reason: z.string(),
  at: z.string(),
  cashSessionId: z.string().nullable(),
});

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
