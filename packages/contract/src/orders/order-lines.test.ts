import { describe, expect, it } from 'vitest';

import { discountSchema, orderLineSchema } from './order-lines.js';

const LINE = {
  id: '00000000-0000-7000-8000-000000000001',
  productId: '00000000-0000-7000-8000-000000000002',
  variantId: null,
  name: { vi: 'Hotdog phô mai', en: '' },
  variantName: null,
  unitPrice: 45_000,
  modifiers: [],
  quantity: 2,
  note: '   ',
  taxRatePercent: null,
  discount: null,
  status: 'pending',
};

describe('orderLineSchema', () => {
  it('normalises names and notes', () => {
    expect(orderLineSchema.parse(LINE)).toMatchObject({
      name: { vi: 'Hotdog phô mai' },
      note: null,
    });
  });

  it('refuses fractional money and quantities', () => {
    expect(orderLineSchema.safeParse({ ...LINE, unitPrice: 1.5 }).success).toBe(false);
    expect(orderLineSchema.safeParse({ ...LINE, quantity: 0 }).success).toBe(false);
    expect(orderLineSchema.safeParse({ ...LINE, quantity: 1000 }).success).toBe(false);
  });
});

describe('discountSchema', () => {
  it('takes a percentage up to 100 or a whole amount', () => {
    expect(discountSchema.parse({ kind: 'percent', percent: 12.5 })).toEqual({
      kind: 'percent',
      percent: 12.5,
    });
    expect(discountSchema.safeParse({ kind: 'percent', percent: 101 }).success).toBe(false);
    expect(discountSchema.safeParse({ kind: 'amount', amount: 500.5 }).success).toBe(false);
  });
});
