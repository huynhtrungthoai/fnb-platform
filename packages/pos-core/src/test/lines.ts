/** Builds order lines for the pricing and printing tests. */
import { id } from './menu-fixture.js';

import type { Discount, OrderLine } from '@fnb/contract';

/** A line with sensible defaults; ids come from `n`. */
export function makeLine(
  n: number,
  unitPrice: number,
  quantity = 1,
  patch: Partial<OrderLine> = {},
): OrderLine {
  return {
    id: id(1000 + n),
    productId: id(2000 + n),
    variantId: null,
    name: { vi: `Món ${n}` },
    variantName: null,
    unitPrice,
    modifiers: [],
    quantity,
    note: null,
    taxRatePercent: null,
    discount: null,
    status: 'pending',
    ...patch,
  };
}

/** A percentage discount. */
export const percent = (value: number): Discount => ({ kind: 'percent', percent: value });

/** An amount discount. */
export const amount = (value: number): Discount => ({ kind: 'amount', amount: value });
