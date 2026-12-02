import { describe, expect, it } from 'vitest';

import { planRefund } from './refund.js';

const LINES = [
  { lineId: 'a', total: 100_000, quantity: 3, refundedQuantity: 0 },
  { lineId: 'b', total: 45_000, quantity: 1, refundedQuantity: 0 },
];

describe('planRefund (POS-23, PAY-22)', () => {
  it('gives back every line and all the money still paid for a full refund', () => {
    const plan = planRefund({
      lines: LINES,
      paidAmount: 150_000,
      refundedAmount: 0,
      selection: null,
    });
    expect(plan).toMatchObject({ isFull: true, amount: 150_000, left: 150_000 });
    expect(plan.lines.map((line) => [line.lineId, line.quantity])).toEqual([
      ['a', 3],
      ['b', 1],
    ]);
  });

  it('gives each picked line its share; shares add up to the line', () => {
    const first = planRefund({
      lines: LINES,
      paidAmount: 145_000,
      refundedAmount: 0,
      selection: [{ lineId: 'a', quantity: 1 }],
    });
    expect(first).toMatchObject({ isFull: false, amount: 33_333 });
    const rest = planRefund({
      lines: [
        { lineId: 'a', total: 100_000, quantity: 3, refundedQuantity: 1 },
        { lineId: 'b', total: 45_000, quantity: 1, refundedQuantity: 0 },
      ],
      paidAmount: 145_000,
      refundedAmount: 33_333,
      selection: [{ lineId: 'a', quantity: 2 }],
    });
    expect(first.amount + rest.amount).toBe(100_000);
  });

  it('cuts quantities to what is left and never gives back more than was paid', () => {
    const plan = planRefund({
      lines: LINES,
      paidAmount: 145_000,
      refundedAmount: 140_000,
      selection: [
        { lineId: 'b', quantity: 5 },
        { lineId: 'missing', quantity: 1 },
      ],
    });
    expect(plan.lines).toEqual([{ lineId: 'b', quantity: 1, amount: 45_000 }]);
    expect(plan.amount).toBe(5_000);
  });
});
