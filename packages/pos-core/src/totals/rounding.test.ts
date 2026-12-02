import { describe, expect, it } from 'vitest';

import { allocateProportionally } from './allocate.js';
import {
  cashPaymentRounding,
  cashRoundingFromBranch,
  DEFAULT_CASH_ROUNDING,
  roundCashAmount,
} from './rounding.js';
import { computeTax } from './tax.js';

describe('roundCashAmount', () => {
  it('does nothing by default', () => {
    expect(roundCashAmount(198_437)).toEqual({ amount: 198_437, roundingAmount: 0 });
  });

  it('rounds to the step in the chosen direction', () => {
    expect(roundCashAmount(198_400, { step: 1_000, mode: 'nearest' })).toEqual({
      amount: 198_000,
      roundingAmount: -400,
    });
    expect(roundCashAmount(198_500, { step: 1_000, mode: 'nearest' }).amount).toBe(199_000);
    expect(roundCashAmount(198_900, { step: 1_000, mode: 'down' }).amount).toBe(198_000);
    expect(roundCashAmount(198_100, { step: 1_000, mode: 'up' }).amount).toBe(199_000);
    expect(roundCashAmount(12_250, { step: 500, mode: 'nearest' }).amount).toBe(12_500);
    expect(roundCashAmount(12_000, { step: 500, mode: 'up' }).roundingAmount).toBe(0);
  });

  it('refuses a bad step or a fractional amount', () => {
    expect(() => roundCashAmount(1_000, { step: 0, mode: 'nearest' })).toThrow(RangeError);
    expect(() => roundCashAmount(10.5)).toThrow(RangeError);
  });
});

describe('cash rounding of a branch (D-46)', () => {
  it('rounds up to the branch step, 1.000đ when the setting is missing', () => {
    expect(cashRoundingFromBranch(null)).toEqual(DEFAULT_CASH_ROUNDING);
    expect(cashRoundingFromBranch({ cashRoundingStep: 500 })).toEqual({ step: 500, mode: 'up' });
    expect(DEFAULT_CASH_ROUNDING).toEqual({ step: 1_000, mode: 'up' });
  });

  it('rounds only the cash payment that settles what is due', () => {
    const rule = cashRoundingFromBranch({ cashRoundingStep: 1_000 });
    expect(cashPaymentRounding({ method: 'cash', amount: 52_300, due: 52_300 }, rule)).toBe(700);
    expect(cashPaymentRounding({ method: 'cash', amount: 52_000, due: 52_000 }, rule)).toBe(0);
    // A part paid in cash, a card and a transfer pay the exact amount.
    expect(cashPaymentRounding({ method: 'cash', amount: 20_000, due: 52_300 }, rule)).toBe(0);
    expect(cashPaymentRounding({ method: 'card', amount: 52_300, due: 52_300 }, rule)).toBe(0);
    expect(
      cashPaymentRounding({ method: 'cash', amount: 52_300, due: 52_300 }, NO_ROUNDING_STEP),
    ).toBe(0);
  });
});

const NO_ROUNDING_STEP = cashRoundingFromBranch({ cashRoundingStep: 1 });

describe('allocateProportionally', () => {
  it('rounds down and gives spare dong to the largest weights', () => {
    expect(allocateProportionally(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(allocateProportionally(100, [100, 200, 300, 400])).toEqual([10, 20, 30, 40]);
    expect(allocateProportionally(10, [30, 30, 30])).toEqual([4, 3, 3]);
  });

  it('never gives a line more than its weight', () => {
    expect(allocateProportionally(1_001, [1, 1_000])).toEqual([1, 1_000]);
    expect(allocateProportionally(3, [1, 1, 1])).toEqual([1, 1, 1]);
  });

  it('handles zero and refuses more than there is', () => {
    expect(allocateProportionally(0, [5, 5])).toEqual([0, 0]);
    expect(allocateProportionally(0, [])).toEqual([]);
    expect(() => allocateProportionally(11, [5, 5])).toThrow(RangeError);
  });
});

describe('computeTax', () => {
  it('takes tax out of or adds it on top of an amount, half up', () => {
    expect(computeTax(108_000, 8, true)).toBe(8_000);
    expect(computeTax(100_000, 8, false)).toBe(8_000);
    expect(computeTax(10_750, 7.5, false)).toBe(806);
    expect(computeTax(100_000, 0, true)).toBe(0);
    expect(computeTax(0, 10, true)).toBe(0);
    // Large amounts stay exact.
    expect(computeTax(999_999_999_999, 10, false)).toBe(100_000_000_000);
  });
});
