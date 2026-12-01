/**
 * VAT on an amount at a rate in percent (two decimals). Prices that include tax have the tax
 * taken out (`amount × r / (100 + r)`); prices without tax get it on top (`amount × r / 100`).
 * Rounded half up to a whole dong. Computed on basis points with BigInt, so 8 % or 7.5 % is
 * exact and large amounts do not lose precision.
 */
export function computeTax(amount: number, ratePercent: number, pricesIncludeTax: boolean): number {
  const basisPoints = Math.round(ratePercent * 100);
  if (amount <= 0 || basisPoints <= 0) {
    return 0;
  }
  const divisor = BigInt(pricesIncludeTax ? 10_000 + basisPoints : 10_000);
  const numerator = BigInt(amount) * BigInt(basisPoints);
  return Number((numerator * 2n + divisor) / (divisor * 2n));
}
