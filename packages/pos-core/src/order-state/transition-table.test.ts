/** Every order status × payment status × event, checked against the rules of 12 (D-23, D-26). */
import { describe, expect, it } from 'vitest';

import { transitionOrder, type OrderEvent } from './order-state.js';

import type { OrderStatus, PaymentStatus } from '@fnb/contract';

const STATUSES: OrderStatus[] = ['draft', 'sent', 'served', 'completed', 'voided'];
const PAYMENTS: PaymentStatus[] = [
  'unpaid',
  'partially_paid',
  'paid',
  'partially_refunded',
  'refunded',
];
const EVENTS: OrderEvent[] = ['send_to_kitchen', 'mark_served', 'complete', 'void'];
const SERVED = [{ status: 'served' as const }];

/** The expected next status, or null when the change must be refused. */
function expected(
  status: OrderStatus,
  payment: PaymentStatus,
  event: OrderEvent,
): OrderStatus | null {
  switch (event) {
    case 'send_to_kitchen':
      return status === 'draft' && payment === 'paid' ? 'sent' : null;
    case 'mark_served':
      return status === 'sent' ? 'served' : null;
    case 'complete':
      return status === 'served' && payment === 'paid' ? 'completed' : null;
    case 'void':
      return ['draft', 'sent', 'served'].includes(status) && payment === 'unpaid' ? 'voided' : null;
  }
}

describe('order transition table', () => {
  for (const status of STATUSES) {
    for (const payment of PAYMENTS) {
      for (const event of EVENTS) {
        const next = expected(status, payment, event);
        it(`${status} / ${payment} + ${event} → ${next ?? 'refused'}`, () => {
          const result = transitionOrder({ status, paymentStatus: payment }, event, SERVED);
          expect(result.ok ? result.state : null).toEqual(
            next ? { status: next, paymentStatus: payment } : null,
          );
        });
      }
    }
  }
});
