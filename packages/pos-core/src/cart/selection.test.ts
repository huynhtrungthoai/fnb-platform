import { describe, expect, it } from 'vitest';

import { IDS, MENU, NOW, id } from '../test/menu-fixture.js';
import { getProductAvailability, isSoldOutAt } from './availability.js';
import {
  buildOrderLine,
  checkSelection,
  requiresPicker,
  selectionFromLine,
  type ProductSelection,
} from './selection.js';

function product(productId: string) {
  const found = MENU.products.get(productId);
  if (!found) {
    throw new Error(`fixture product ${productId} missing`);
  }
  return found;
}

const hotdog = (patch: Partial<ProductSelection> = {}): ProductSelection => ({
  productId: IDS.hotdog,
  variantId: null,
  modifiers: [{ groupId: IDS.sauce, modifierId: IDS.sauceHot, quantity: 1 }],
  quantity: 1,
  note: null,
  ...patch,
});

describe('availability', () => {
  it('reads a sold-out mark at a given moment', () => {
    expect(isSoldOutAt(null, NOW)).toBe(false);
    expect(isSoldOutAt({ since: '2026-12-01T00:00:00Z', until: null }, NOW)).toBe(true);
    expect(isSoldOutAt({ since: '2026-12-01T00:00:00Z', until: NOW.toISOString() }, NOW)).toBe(
      false,
    );
    expect(isSoldOutAt({ since: '2026-12-01T00:00:00Z', until: '2026-12-02T00:00:00Z' }, NOW)).toBe(
      true,
    );
  });

  it('marks products sold out by their own mark, and sells them again once it expires', () => {
    expect(getProductAvailability(MENU, product(IDS.soldOut), NOW)).toMatchObject({
      isSoldOut: true,
      reason: 'marked',
    });
    expect(getProductAvailability(MENU, product(IDS.reopened), NOW).isSoldOut).toBe(false);
  });

  it('treats a product whose required group has no option left as sold out', () => {
    expect(getProductAvailability(MENU, product(IDS.wings), NOW)).toEqual({
      isSoldOut: true,
      reason: 'required_group_sold_out',
      exhaustedGroupIds: [IDS.wingSauce],
    });
    // The hot sauce comes back the next business day; BBQ stays out, one option is enough.
    const later = new Date('2026-12-01T18:00:00Z');
    expect(getProductAvailability(MENU, product(IDS.wings), later).isSoldOut).toBe(false);
  });

  it('ignores optional groups that ran out', () => {
    expect(getProductAvailability(MENU, product(IDS.hotdog), NOW).isSoldOut).toBe(false);
  });
});

describe('requiresPicker', () => {
  it('adds plain products straight away and opens the dialog otherwise', () => {
    expect(requiresPicker(product(IDS.tea))).toBe(false);
    expect(requiresPicker(product(IDS.burger))).toBe(true);
    expect(requiresPicker(product(IDS.hotdog))).toBe(true);
    expect(requiresPicker(product(IDS.fish))).toBe(true);
  });
});

describe('checkSelection', () => {
  it('accepts a complete selection', () => {
    expect(checkSelection(MENU, hotdog(), NOW)).toEqual([]);
  });

  it('needs the minimum of a required group', () => {
    expect(checkSelection(MENU, hotdog({ modifiers: [] }), NOW)).toEqual([
      { code: 'below_min', groupId: IDS.sauce },
    ]);
  });

  it('caps distinct options at the maximum and repeats at maxRepeat', () => {
    const issues = checkSelection(
      MENU,
      hotdog({
        modifiers: [
          { groupId: IDS.sauce, modifierId: IDS.sauceHot, quantity: 1 },
          { groupId: IDS.sauce, modifierId: IDS.sauceSweet, quantity: 1 },
          { groupId: IDS.topping, modifierId: IDS.cheese, quantity: 3 },
        ],
      }),
      NOW,
    );
    expect(issues).toEqual([
      { code: 'above_max_repeat', groupId: IDS.topping, modifierId: IDS.cheese },
      { code: 'above_max', groupId: IDS.sauce },
    ]);
  });

  it('refuses sold-out, unknown and duplicated options', () => {
    const issues = checkSelection(
      MENU,
      hotdog({
        modifiers: [
          { groupId: IDS.sauce, modifierId: IDS.sauceHot, quantity: 1 },
          { groupId: IDS.topping, modifierId: IDS.onion, quantity: 1 },
          { groupId: IDS.topping, modifierId: IDS.onion, quantity: 1 },
          { groupId: IDS.topping, modifierId: IDS.sauceSweet, quantity: 1 },
        ],
      }),
      NOW,
    );
    expect(issues.map((issue) => issue.code)).toEqual([
      'modifier_sold_out',
      'duplicate_modifier',
      'unknown_modifier',
    ]);
  });

  it('checks the variant, the product and the price', () => {
    const burger = { productId: IDS.burger, modifiers: [], quantity: 1, note: null };
    expect(checkSelection(MENU, { ...burger, variantId: null }, NOW)).toEqual([
      { code: 'variant_required' },
    ]);
    expect(checkSelection(MENU, { ...burger, variantId: id(999) }, NOW)).toEqual([
      { code: 'unknown_variant' },
    ]);
    expect(checkSelection(MENU, { ...burger, productId: id(998), variantId: null }, NOW)).toEqual([
      { code: 'unknown_product' },
    ]);
    expect(
      checkSelection(MENU, { ...burger, productId: IDS.soldOut, variantId: null }, NOW),
    ).toEqual([{ code: 'product_sold_out' }]);
    expect(
      checkSelection(MENU, { ...burger, productId: IDS.noPrice, variantId: null }, NOW),
    ).toEqual([{ code: 'price_missing' }]);
  });

  it('needs a typed price for open-price products only', () => {
    const fish = { productId: IDS.fish, variantId: null, modifiers: [], quantity: 1, note: null };
    expect(checkSelection(MENU, fish, NOW)).toEqual([{ code: 'open_price_required' }]);
    expect(checkSelection(MENU, { ...fish, openPrice: 12.5 }, NOW)).toEqual([
      { code: 'open_price_required' },
    ]);
    expect(checkSelection(MENU, { ...fish, openPrice: 120_000 }, NOW)).toEqual([]);
    expect(checkSelection(MENU, hotdog({ openPrice: 1000 }), NOW)).toEqual([
      { code: 'unexpected_open_price' },
    ]);
  });

  it('bounds quantity and note', () => {
    expect(checkSelection(MENU, hotdog({ quantity: 0 }), NOW)).toEqual([
      { code: 'invalid_quantity' },
    ]);
    expect(checkSelection(MENU, hotdog({ quantity: 1.5 }), NOW)).toEqual([
      { code: 'invalid_quantity' },
    ]);
    expect(checkSelection(MENU, hotdog({ quantity: 1000 }), NOW)).toEqual([
      { code: 'invalid_quantity' },
    ]);
    expect(checkSelection(MENU, hotdog({ note: 'x'.repeat(201) }), NOW)).toEqual([
      { code: 'note_too_long' },
    ]);
  });
});

describe('buildOrderLine', () => {
  it('copies names and prices from the snapshot, options in menu order', () => {
    const result = buildOrderLine(
      MENU,
      hotdog({
        modifiers: [
          { groupId: IDS.topping, modifierId: IDS.cheese, quantity: 2 },
          { groupId: IDS.sauce, modifierId: IDS.sauceHot, quantity: 1 },
        ],
        quantity: 2,
        note: '  ít hành  ',
      }),
      NOW,
      id(500),
    );
    expect(result).toEqual({
      ok: true,
      line: {
        id: id(500),
        productId: IDS.hotdog,
        variantId: null,
        name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
        variantName: null,
        unitPrice: 45_000,
        modifiers: [
          {
            modifierId: IDS.sauceHot,
            groupId: IDS.sauce,
            name: { vi: 'Sốt cay' },
            priceDelta: 0,
            quantity: 1,
          },
          {
            modifierId: IDS.cheese,
            groupId: IDS.topping,
            name: { vi: 'Phô mai' },
            priceDelta: 10_000,
            quantity: 2,
          },
        ],
        quantity: 2,
        note: 'ít hành',
        taxRatePercent: null,
        discount: null,
        status: 'pending',
      },
    });
  });

  it('prices a variant and an open-price product', () => {
    const burger = buildOrderLine(
      MENU,
      { productId: IDS.burger, variantId: IDS.burgerM, modifiers: [], quantity: 1, note: null },
      NOW,
      id(501),
    );
    expect(burger.ok && burger.line).toMatchObject({
      unitPrice: 59_000,
      variantName: { vi: 'Vừa' },
    });
    const fish = buildOrderLine(
      MENU,
      {
        productId: IDS.fish,
        variantId: null,
        modifiers: [],
        quantity: 1,
        note: null,
        openPrice: 88_000,
      },
      NOW,
      id(502),
    );
    expect(fish.ok && fish.line.unitPrice).toBe(88_000);
    expect(fish.ok && selectionFromLine(MENU, fish.line).openPrice).toBe(88_000);
  });

  it('returns the issues instead of a line', () => {
    expect(buildOrderLine(MENU, hotdog({ modifiers: [] }), NOW, id(503))).toEqual({
      ok: false,
      issues: [{ code: 'below_min', groupId: IDS.sauce }],
    });
  });

  it('round-trips through selectionFromLine for editing (POS-04)', () => {
    const selection = hotdog({ quantity: 3, note: 'không cay' });
    const result = buildOrderLine(MENU, selection, NOW, id(504));
    expect(result.ok && selectionFromLine(MENU, result.line)).toEqual({
      ...selection,
      openPrice: null,
    });
  });
});
