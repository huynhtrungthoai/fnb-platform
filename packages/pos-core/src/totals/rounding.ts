import { DEFAULT_CASH_ROUNDING_STEP } from '@fnb/contract';
import { assertVndAmount } from '@fnb/utils';

import type { BranchSettings } from '@fnb/contract';

/** How cash amounts are rounded (POS-15). */
export interface CashRoundingRule {
  /** Round to a multiple of this many dong; 1 turns rounding off. */
  step: number;
  /** `nearest` rounds a half step up. */
  mode: 'nearest' | 'down' | 'up';
}

/** No rounding. */
export const NO_CASH_ROUNDING: CashRoundingRule = { step: 1, mode: 'nearest' };

/** D-46: cash is rounded up, to the branch step (default 1.000đ). */
export const DEFAULT_CASH_ROUNDING: CashRoundingRule = {
  step: DEFAULT_CASH_ROUNDING_STEP,
  mode: 'up',
};

/** The cash rounding rule of a branch (D-46): always up, to `cashRoundingStep`. */
export function cashRoundingFromBranch(
  branch: Partial<Pick<BranchSettings, 'cashRoundingStep'>> | null | undefined,
): CashRoundingRule {
  return { step: branch?.cashRoundingStep ?? DEFAULT_CASH_ROUNDING_STEP, mode: 'up' };
}

/** A cash amount after rounding, and the difference kept as `rounding_amount` (RPT-15). */
export interface RoundedCash {
  amount: number;
  roundingAmount: number;
}

/**
 * Rounds the part paid in cash (12, "Làm tròn"). Transfers pay the exact amount, so this is
 * applied by the payment step, never inside the order total.
 */
export function roundCashAmount(
  amount: number,
  rule: CashRoundingRule = NO_CASH_ROUNDING,
): RoundedCash {
  assertVndAmount(amount, 'amount');
  const { step, mode } = rule;
  if (!Number.isSafeInteger(step) || step < 1) {
    throw new RangeError(`step must be a positive integer, received ${String(step)}`);
  }
  const lower = Math.floor(amount / step) * step;
  const remainder = amount - lower;
  let rounded = lower;
  if (remainder > 0) {
    switch (mode) {
      case 'down':
        rounded = lower;
        break;
      case 'up':
        rounded = lower + step;
        break;
      case 'nearest':
        rounded = remainder * 2 >= step ? lower + step : lower;
        break;
    }
  }
  return { amount: rounded, roundingAmount: rounded - amount };
}

/**
 * Rounding of one payment (12 step 9, D-46). Only a cash payment that settles what is still due
 * is rounded; a card, a transfer or a cash part that leaves something due pays the exact amount.
 * The POS sends the result as `roundingAmount` and the server recomputes it.
 */
export function cashPaymentRounding(
  payment: { method: string; amount: number; due: number },
  rule: CashRoundingRule,
): number {
  if (payment.method !== 'cash' || payment.amount <= 0 || payment.amount !== payment.due) {
    return 0;
  }
  return roundCashAmount(payment.amount, rule).roundingAmount;
}
