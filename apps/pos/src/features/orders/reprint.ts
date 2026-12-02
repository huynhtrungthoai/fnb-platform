import { db } from '../../lib/db';
import { getLocalOrder, saveLocalOrder } from '../payment/order-history';

import type { PosDatabase } from '../../lib/db';
import type { LocalOrder } from '../payment/order-history';

/**
 * Counts one more print of a paid order (PRINT-24): the copy is marked "BẢN IN LẠI (lần n)".
 * Returns the order with its new count.
 */
export async function markReprinted(
  order: LocalOrder,
  database: PosDatabase = db,
): Promise<LocalOrder> {
  const stored = (await getLocalOrder(order.id, database)) ?? order;
  const next = { ...stored, reprintCount: stored.reprintCount + 1 };
  await saveLocalOrder(next, database);
  return next;
}
