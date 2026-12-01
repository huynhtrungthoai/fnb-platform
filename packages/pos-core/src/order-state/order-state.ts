import type { OrderItemStatus, OrderStatus, PaymentStatus } from '@fnb/contract';

/** The two independent states of an order (D-23). */
export interface OrderState {
  status: OrderStatus;
  paymentStatus: PaymentStatus;
}

/** A change asked of an order's preparation state. */
export type OrderEvent = 'send_to_kitchen' | 'mark_served' | 'complete' | 'void';

/** Why an order change was refused. */
export type OrderTransitionError =
  'invalid_transition' | 'payment_required' | 'order_paid' | 'items_not_served';

/** Result of an order change. */
export type OrderTransitionResult =
  { ok: true; state: OrderState } | { ok: false; code: OrderTransitionError };

/** Options of the order rules. */
export interface OrderRules {
  /** Pay before the kitchen gets the order (D-26). On for every order type; default true. */
  requirePaymentBeforeKitchen?: boolean;
}

/** A new order: draft and unpaid. */
export const NEW_ORDER_STATE: OrderState = { status: 'draft', paymentStatus: 'unpaid' };

/** Items that still count: everything except voided ones. */
function activeItems(items: readonly { status: OrderItemStatus }[]) {
  return items.filter((item) => item.status !== 'voided');
}

/** True when every item still counted has been handed out (and there is at least one). */
export function isFullyServed(items: readonly { status: OrderItemStatus }[]): boolean {
  const active = activeItems(items);
  return active.length > 0 && active.every((item) => item.status === 'served');
}

/** Lines and order data can change only on an unpaid draft ("Đơn đã thanh toán không sửa được"). */
export function canEditOrder(state: OrderState): boolean {
  return state.status === 'draft' && state.paymentStatus === 'unpaid';
}

/**
 * Applies an event to the preparation state (12, "Vòng đời đơn"):
 * - `send_to_kitchen`: draft → sent, once paid in full (D-26) unless the rule is turned off;
 * - `mark_served`: sent → served, when every item still counted is served;
 * - `complete`: served → completed, when `payment_status = paid`;
 * - `void`: draft, sent or served → voided while nothing is paid (POS-22). A paid order is
 *   refunded instead (POS-23), never voided.
 */
export function transitionOrder(
  state: OrderState,
  event: OrderEvent,
  items: readonly { status: OrderItemStatus }[] = [],
  rules: OrderRules = {},
): OrderTransitionResult {
  const { status, paymentStatus } = state;
  const fail = (code: OrderTransitionError): OrderTransitionResult => ({ ok: false, code });
  const move = (next: OrderStatus): OrderTransitionResult => ({
    ok: true,
    state: { status: next, paymentStatus },
  });

  switch (event) {
    case 'send_to_kitchen':
      if (status !== 'draft') {
        return fail('invalid_transition');
      }
      if ((rules.requirePaymentBeforeKitchen ?? true) && paymentStatus !== 'paid') {
        return fail('payment_required');
      }
      return move('sent');
    case 'mark_served':
      if (status !== 'sent') {
        return fail('invalid_transition');
      }
      return isFullyServed(items) ? move('served') : fail('items_not_served');
    case 'complete':
      if (status !== 'served') {
        return fail('invalid_transition');
      }
      return paymentStatus === 'paid' ? move('completed') : fail('payment_required');
    case 'void':
      if (status === 'completed' || status === 'voided') {
        return fail('invalid_transition');
      }
      return paymentStatus === 'unpaid' ? move('voided') : fail('order_paid');
  }
}

/**
 * Moves the order forward by itself once its items allow it: sent → served when everything is
 * handed out, served → completed when also paid. Returns the state unchanged otherwise.
 */
export function reconcileOrderStatus(
  state: OrderState,
  items: readonly { status: OrderItemStatus }[],
): OrderState {
  let current = state;
  if (current.status === 'sent') {
    const served = transitionOrder(current, 'mark_served', items);
    current = served.ok ? served.state : current;
  }
  if (current.status === 'served') {
    const completed = transitionOrder(current, 'complete', items);
    current = completed.ok ? completed.state : current;
  }
  return current;
}

/** Money received and given back on an order, net of change handed to the customer. */
export interface PaymentAmounts {
  total: number;
  paid: number;
  refunded: number;
}

/**
 * The payment state from the amounts (12): nothing paid → `unpaid`, part → `partially_paid`,
 * all → `paid`; after a refund, `partially_refunded` until everything paid is given back,
 * then `refunded`. An order whose total is 0 (fully discounted) counts as paid.
 */
export function derivePaymentStatus({ total, paid, refunded }: PaymentAmounts): PaymentStatus {
  if (refunded > 0) {
    return refunded >= paid ? 'refunded' : 'partially_refunded';
  }
  if (paid >= total) {
    return 'paid';
  }
  return paid > 0 ? 'partially_paid' : 'unpaid';
}
