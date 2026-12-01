import { describe, expect, it } from 'vitest';

import { checkProductPricing, createProductSchema } from './products.js';

describe('checkProductPricing', () => {
  it('needs a price for a single-price product', () => {
    expect(checkProductPricing({ kind: 'standard', price: null, variants: [] })).toEqual([
      { path: 'price', rule: 'required' },
    ]);
    expect(checkProductPricing({ kind: 'addon', price: 5000, variants: [] })).toEqual([]);
  });

  it('prices a product with variants by the variants, with one default at most', () => {
    expect(
      checkProductPricing({ kind: 'standard', price: null, variants: [{ isDefault: true }] }),
    ).toEqual([]);
    expect(
      checkProductPricing({
        kind: 'standard',
        price: null,
        variants: [{ isDefault: true }, { isDefault: true }],
      }),
    ).toEqual([{ path: 'variants', rule: 'one_default' }]);
  });

  it('lets the cashier price an open-price product', () => {
    expect(checkProductPricing({ kind: 'open_price', price: null, variants: [] })).toEqual([]);
    expect(
      checkProductPricing({ kind: 'open_price', price: 1000, variants: [{ isDefault: false }] }),
    ).toEqual([
      { path: 'price', rule: 'open_price' },
      { path: 'variants', rule: 'open_price' },
    ]);
  });
});

describe('createProductSchema', () => {
  it('upper-cases codes and fills defaults', () => {
    const parsed = createProductSchema.parse({
      categoryId: '01900000-0000-7000-8000-000000000001',
      sku: ' hd-01 ',
      name: { vi: 'Hotdog' },
      price: 35_000,
    });
    expect(parsed).toMatchObject({ sku: 'HD-01', kind: 'standard', variants: [], unit: null });
  });

  it('reports the pricing rule on the field', () => {
    const result = createProductSchema.safeParse({
      categoryId: '01900000-0000-7000-8000-000000000001',
      name: { vi: 'Hotdog' },
    });
    expect(result.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([
      ['price', 'required'],
    ]);
  });
});
