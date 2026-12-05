import { formatQuantity, localize } from '@fnb/i18n';

import type { Ingredient, Locale, StockRow, StockStatus } from '@fnb/contract';

const SEVERITY: Record<StockStatus, number> = { ok: 0, low: 1, out: 2, negative: 3 };

/** Worst status of an ingredient over the branches shown (INV-44): one bad branch flags it. */
export function worstStatus(row: StockRow | undefined): StockStatus {
  let worst: StockStatus = 'ok';
  for (const level of row?.levels ?? []) {
    if (SEVERITY[level.status] > SEVERITY[worst]) {
      worst = level.status;
    }
  }
  return worst;
}

/** Stock of an ingredient summed over the branches shown, in thousandths to avoid drift. */
export function totalQuantity(row: StockRow | undefined): number {
  const milli = (row?.levels ?? []).reduce(
    (sum, level) => sum + Math.round(level.quantity * 1000),
    0,
  );
  return milli / 1000;
}

/** `cái · thùng = 50 cái`: the base unit, then each purchase unit with its factor (INV-02). */
export function unitSummary(ingredient: Ingredient, locale: Locale): string {
  const base = localize(ingredient.baseUnit, locale);
  const units = ingredient.units.map(
    (unit) =>
      `${localize(unit.name, locale)} = ${formatQuantity(unit.factor, ingredient.baseUnit, locale)}`,
  );
  return [base, ...units].join(' · ');
}
