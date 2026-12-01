import { assertVndAmount } from '@fnb/utils';

/** How cash amounts are rounded (POS-15). */
export interface CashRoundingRule {
  /** Round to a multiple of this many dong; 1 turns rounding off. */
  step: number;
  /** `nearest` rounds a half step up. */
  mode: 'nearest' | 'down' | 'up';
}

/**
 * No rounding: the step and direction are a shop decision not taken yet, and there is no branch
 * setting for them (12, `pos-core`).
 */
export const NO_CASH_ROUNDING: CashRoundingRule = { step: 1, mode: 'nearest' };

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
