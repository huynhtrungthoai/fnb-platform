import { describe, expect, it } from 'vitest';

import {
  NEW_ORDER_STATE,
  canEditOrder,
  derivePaymentStatus,
  isFullyServed,
  reconcileOrderStatus,
  transitionOrder,
  type OrderState,
} from './order-state.js';

import type { OrderItemStatus } from '@fnb/contract';

const items = (...statuses: OrderItemStatus[]) => statuses.map((status) => ({ status }));
const paidDraft: OrderState = { status: 'draft', paymentStatus: 'paid' };

describe('transitionOrder', () => {
  it('follows the counter flow: pay, send, serve, complete (D-26)', () => {
    const sent = transitionOrder(paidDraft, 'send_to_kitchen');
    expect(sent).toEqual({ ok: true, state: { status: 'sent', paymentStatus: 'paid' } });
    const served = sent.ok && transitionOrder(sent.state, 'mark_served', items('served', 'voided'));
    expect(served).toEqual({ ok: true, state: { status: 'served', paymentStatus: 'paid' } });
    const completed = served && served.ok && transitionOrder(served.state, 'complete');
    expect(completed).toEqual({ ok: true, state: { status: 'completed', paymentStatus: 'paid' } });
  });

  it('keeps an unpaid order out of the kitchen unless the rule is off', () => {
    expect(transitionOrder(NEW_ORDER_STATE, 'send_to_kitchen')).toEqual({
      ok: false,
      code: 'payment_required',
    });
    expect(
      transitionOrder({ status: 'draft', paymentStatus: 'partially_paid' }, 'send_to_kitchen'),
    ).toEqual({ ok: false, code: 'payment_required' });
    expect(
      transitionOrder(NEW_ORDER_STATE, 'send_to_kitchen', [], {
        requirePaymentBeforeKitchen: false,
      }),
    ).toEqual({ ok: true, state: { status: 'sent', paymentStatus: 'unpaid' } });
  });

  it('serves only when every item still counted is served', () => {
    const sent: OrderState = { status: 'sent', paymentStatus: 'paid' };
    expect(transitionOrder(sent, 'mark_served', items('served', 'ready'))).toEqual({
      ok: false,
      code: 'items_not_served',
    });
    expect(transitionOrder(sent, 'mark_served', items('voided'))).toEqual({
      ok: false,
      code: 'items_not_served',
    });
  });

  it('completes only a served order that is paid', () => {
    expect(
      transitionOrder({ status: 'served', paymentStatus: 'partially_refunded' }, 'complete'),
    ).toEqual({ ok: false, code: 'payment_required' });
    expect(transitionOrder({ status: 'sent', paymentStatus: 'paid' }, 'complete')).toEqual({
      ok: false,
      code: 'invalid_transition',
    });
  });

  it('voids unpaid orders only; paid ones are refunded', () => {
    expect(transitionOrder(NEW_ORDER_STATE, 'void')).toEqual({
      ok: true,
      state: { status: 'voided', paymentStatus: 'unpaid' },
    });
    expect(transitionOrder({ status: 'sent', paymentStatus: 'unpaid' }, 'void').ok).toBe(true);
    expect(transitionOrder(paidDraft, 'void')).toEqual({ ok: false, code: 'order_paid' });
    expect(transitionOrder({ status: 'draft', paymentStatus: 'partially_paid' }, 'void')).toEqual({
      ok: false,
      code: 'order_paid',
    });
    expect(transitionOrder({ status: 'completed', paymentStatus: 'paid' }, 'void')).toEqual({
      ok: false,
      code: 'invalid_transition',
    });
    expect(transitionOrder({ status: 'voided', paymentStatus: 'unpaid' }, 'void')).toEqual({
      ok: false,
      code: 'invalid_transition',
    });
  });

  it('refuses to send twice', () => {
    expect(transitionOrder({ status: 'sent', paymentStatus: 'paid' }, 'send_to_kitchen')).toEqual({
      ok: false,
      code: 'invalid_transition',
    });
  });
});

describe('reconcileOrderStatus', () => {
  it('moves a sent order to completed once served and paid', () => {
    expect(
      reconcileOrderStatus({ status: 'sent', paymentStatus: 'paid' }, items('served', 'served')),
    ).toEqual({ status: 'completed', paymentStatus: 'paid' });
    expect(
      reconcileOrderStatus({ status: 'sent', paymentStatus: 'unpaid' }, items('served')),
    ).toEqual({ status: 'served', paymentStatus: 'unpaid' });
    expect(reconcileOrderStatus({ status: 'sent', paymentStatus: 'paid' }, items('ready'))).toEqual(
      { status: 'sent', paymentStatus: 'paid' },
    );
  });
});

describe('canEditOrder and isFullyServed', () => {
  it('edits only unpaid drafts', () => {
    expect(canEditOrder(NEW_ORDER_STATE)).toBe(true);
    expect(canEditOrder(paidDraft)).toBe(false);
    expect(canEditOrder({ status: 'sent', paymentStatus: 'unpaid' })).toBe(false);
  });

  it('needs at least one item to be served', () => {
    expect(isFullyServed([])).toBe(false);
    expect(isFullyServed(items('served', 'voided'))).toBe(true);
  });
});

describe('derivePaymentStatus', () => {
  it('derives the payment state from the amounts', () => {
    expect(derivePaymentStatus({ total: 100_000, paid: 0, refunded: 0 })).toBe('unpaid');
    expect(derivePaymentStatus({ total: 100_000, paid: 40_000, refunded: 0 })).toBe(
      'partially_paid',
    );
    expect(derivePaymentStatus({ total: 100_000, paid: 100_000, refunded: 0 })).toBe('paid');
    expect(derivePaymentStatus({ total: 100_000, paid: 100_000, refunded: 30_000 })).toBe(
      'partially_refunded',
    );
    expect(derivePaymentStatus({ total: 100_000, paid: 100_000, refunded: 100_000 })).toBe(
      'refunded',
    );
    expect(derivePaymentStatus({ total: 0, paid: 0, refunded: 0 })).toBe('paid');
  });
});
