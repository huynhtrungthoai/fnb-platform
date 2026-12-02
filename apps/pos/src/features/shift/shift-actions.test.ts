import { describe, expect, it } from 'vitest';

import { localOrderSchema } from '../payment/order-history';
import { summarizeShift } from './shift-actions';

import type { LocalShift } from './shift-store';

const SHIFT: LocalShift = {
  id: 'shift-1',
  status: 'open',
  code: null,
  openedAt: '2026-12-02T03:00:00.000Z',
  openedBy: 'cashier',
  openedByName: 'Nguyễn Lan',
  openingFloat: 500_000,
  movements: [],
  closedAt: null,
  countedAmount: null,
  note: null,
};

const order = (payments: { method: 'cash' | 'card'; amount: number; tip: number }[]) =>
  localOrderSchema.parse({
    id: `order-${payments.length}-${payments[0]?.method ?? ''}`,
    orderType: 'takeaway',
    cart: { lines: [], note: null },
    invoiceNumber: null,
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    guestCount: null,
    surcharges: [],
    lineDiscounts: {},
    orderDiscount: null,
    synced: null,
    payments: payments.map((payment, index) => ({
      id: `pay-${index}`,
      method: payment.method,
      amount: payment.amount,
      tendered: null,
      change: 0,
      roundingAmount: 0,
      tipAmount: payment.tip,
      reference: null,
      at: '2026-12-02T04:00:00.000Z',
      cashSessionId: SHIFT.id,
    })),
    total: payments.reduce((sum, payment) => sum + payment.amount, 0),
    queueNumber: null,
    queuePrefix: null,
    cashierName: 'Nguyễn Lan',
    cashSessionId: SHIFT.id,
    businessDate: '2026-12-02',
    paidAt: '2026-12-02T04:00:00.000Z',
    createdAt: '2026-12-02T04:00:00.000Z',
    updatedAt: '2026-12-02T04:00:00.000Z',
  });

describe('summarizeShift tips (PAY-05, D-54)', () => {
  it('keeps tips out of revenue and counts cash tips in the expected cash', () => {
    const summary = summarizeShift(SHIFT, [
      order([{ method: 'cash', amount: 45_000, tip: 5_000 }]),
      order([{ method: 'card', amount: 30_000, tip: 10_000 }]),
    ]);
    expect(summary).toMatchObject({
      revenue: 75_000,
      cashSales: 45_000,
      cashTips: 5_000,
      tips: 15_000,
      expectedCash: 550_000,
    });
  });
});
