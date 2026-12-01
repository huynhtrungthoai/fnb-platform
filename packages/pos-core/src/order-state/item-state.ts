import type { OrderItemStatus } from '@fnb/contract';

/** A change asked of one item (12: "Món trong đơn có trạng thái riêng"). */
export type ItemEvent = 'send' | 'start' | 'ready' | 'serve' | 'void';

/** Result of an item change. */
export type ItemTransitionResult =
  { ok: true; status: OrderItemStatus } | { ok: false; code: 'invalid_transition' };

/** Order of the forward states; the kitchen may skip steps (bump straight to ready or served). */
const FORWARD: readonly OrderItemStatus[] = ['pending', 'sent', 'preparing', 'ready', 'served'];

const TARGET: Record<Exclude<ItemEvent, 'void'>, OrderItemStatus> = {
  send: 'sent',
  start: 'preparing',
  ready: 'ready',
  serve: 'served',
};

/**
 * Applies an event to an item: `send` only from pending; `start`, `ready` and `serve` move
 * forward from a sent item, never back; `void` from any state before served.
 */
export function transitionItem(status: OrderItemStatus, event: ItemEvent): ItemTransitionResult {
  if (event === 'void') {
    return status === 'served' || status === 'voided'
      ? { ok: false, code: 'invalid_transition' }
      : { ok: true, status: 'voided' };
  }
  const target = TARGET[event];
  const from = FORWARD.indexOf(status);
  const to = FORWARD.indexOf(target);
  const isAllowed =
    event === 'send' ? status === 'pending' : from >= FORWARD.indexOf('sent') && to > from;
  return isAllowed ? { ok: true, status: target } : { ok: false, code: 'invalid_transition' };
}

/**
 * What voiding an item takes (POS-20, POS-21): nothing before it reaches the kitchen; once
 * sent, the `order.void_item` permission, a reason and a void ticket to the kitchen. A served
 * item cannot be voided; it is refunded (POS-23).
 */
export function getItemVoidRequirement(
  status: OrderItemStatus,
): 'free' | 'needs_permission' | 'not_allowed' {
  switch (status) {
    case 'pending':
      return 'free';
    case 'sent':
    case 'preparing':
    case 'ready':
      return 'needs_permission';
    case 'served':
    case 'voided':
      return 'not_allowed';
  }
}
