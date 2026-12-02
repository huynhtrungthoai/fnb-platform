import { api } from '../../lib/api';
import { reportRequest } from '../../lib/network';
import { syncEngine } from '../sync/sync-engine';
import { getLocalOrder, saveLocalOrder } from './order-history';

import type { LocalOrder } from './order-history';

/**
 * Online, the server gives the call number when the payment arrives (POS-09): push the outbox,
 * then read the order back. Returns the order with its number, or unchanged when the server
 * cannot be reached (the number then shows in the order list once synced).
 */
export async function fetchServerQueueNumber(order: LocalOrder): Promise<LocalOrder> {
  if (order.queueNumber !== null) {
    return order;
  }
  try {
    await syncEngine.push();
    const server = await api.orders.get(order.id);
    reportRequest(null);
    if (server.queueNumber === null) {
      return order;
    }
    const stored = (await getLocalOrder(order.id)) ?? order;
    const next = { ...stored, queueNumber: server.queueNumber, queuePrefix: server.queuePrefix };
    await saveLocalOrder(next);
    return next;
  } catch (error) {
    reportRequest(error);
    return order;
  }
}
