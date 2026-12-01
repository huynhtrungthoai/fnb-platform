import { describe, expect, it } from 'vitest';

import { productPriceRange, productStatus } from './product-display';

import type { Product } from '@fnb/contract';

const base: Product = {
  id: '01930000-0000-7000-8000-0000000000d1',
  categoryId: '01930000-0000-7000-8000-0000000000c1',
  sku: 'HD-001',
  name: { vi: 'Hotdog' },
  description: null,
  imageMediaId: null,
  kind: 'standard',
  price: 35_000,
  unit: null,
  taxRatePercent: null,
  isActive: true,
  sortOrder: 0,
  variants: [],
  modifierGroupIds: [],
  atBranch: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const atBranch = { isEnabled: true, price: null, variantPrices: {}, soldOut: null };

describe('productStatus', () => {
  it('ranks stopped, switched off, sold out, then on sale', () => {
    expect(
      productStatus({ ...base, isActive: false, atBranch: { ...atBranch, isEnabled: false } }),
    ).toBe('inactive');
    expect(productStatus({ ...base, atBranch: { ...atBranch, isEnabled: false } })).toBe(
      'disabled',
    );
    expect(
      productStatus({
        ...base,
        atBranch: { ...atBranch, soldOut: { since: base.createdAt, until: null } },
      }),
    ).toBe('soldOut');
    expect(productStatus(base)).toBe('available');
  });
});

describe('productPriceRange', () => {
  it('uses the branch price over the shared one', () => {
    expect(productPriceRange(base)).toEqual({ min: 35_000, max: 35_000 });
    expect(productPriceRange({ ...base, atBranch: { ...atBranch, price: 39_000 } })).toEqual({
      min: 39_000,
      max: 39_000,
    });
  });

  it('spans the variants, each at its branch price when set', () => {
    const variant = (id: string, price: number) => ({
      id,
      name: { vi: id },
      sku: null,
      price,
      isDefault: false,
      sortOrder: 0,
    });
    const product: Product = {
      ...base,
      price: null,
      variants: [variant('m', 30_000), variant('l', 38_000)],
      atBranch: { ...atBranch, variantPrices: { l: 40_000 } },
    };
    expect(productPriceRange(product)).toEqual({ min: 30_000, max: 40_000 });
  });

  it('has no price for an open-price product', () => {
    expect(productPriceRange({ ...base, kind: 'open_price', price: null })).toBeNull();
  });
});
