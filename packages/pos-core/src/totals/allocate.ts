import { assertVndAmount } from '@fnb/utils';

/**
 * Splits `amount` over `weights` in proportion (12, "Phân bổ giảm giá đơn"): each share is
 * rounded down to a whole dong, then the remaining dong go to the largest weights first (the
 * earlier one on a tie). No share exceeds its weight, so the shares always add up to `amount`
 * when `amount` is at most the sum of the weights.
 */
export function allocateProportionally(amount: number, weights: readonly number[]): number[] {
  assertVndAmount(amount, 'amount');
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (amount < 0 || amount > total) {
    throw new RangeError(`cannot allocate ${amount} over weights summing to ${total}`);
  }
  if (amount === 0 || total === 0) {
    return weights.map(() => 0);
  }
  const shares = weights.map((weight) => Math.floor((amount * weight) / total));
  let remainder = amount - shares.reduce((sum, share) => sum + share, 0);
  const order = weights
    .map((weight, index) => ({ weight, index }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  while (remainder > 0) {
    for (const { weight, index } of order) {
      if (remainder === 0) {
        break;
      }
      const share = shares[index] ?? 0;
      if (share < weight) {
        shares[index] = share + 1;
        remainder -= 1;
      }
    }
  }
  return shares;
}
