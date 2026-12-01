import { describe, expect, it } from 'vitest';

import { IDS, MENU, NOW, SNAPSHOT, id } from '../test/menu-fixture.js';
import { getProductAvailability } from './availability.js';
import { addLine, createCart, getProductQuantity, removeLine, replaceLine } from './cart.js';
import { createMenuIndex } from './menu.js';
import { getDefaultSelection, setModifierQuantity, toggleModifier } from './picker.js';
import { buildOrderLine, checkSelection } from './selection.js';

import type { OrderLine } from '@fnb/contract';

/** A menu whose sauce group needs two sauces, one of them sold out, and lists a missing group. */
const STRICT = createMenuIndex({
  ...SNAPSHOT,
  products: SNAPSHOT.products.map((product) =>
    product.id === IDS.hotdog
      ? { ...product, modifierGroupIds: [IDS.sauce, id(4040), IDS.topping] }
      : product,
  ),
  modifierGroups: SNAPSHOT.modifierGroups.map((group) =>
    group.id === IDS.sauce
      ? {
          ...group,
          minSelect: 2,
          maxSelect: 2,
          modifiers: group.modifiers.map((modifier) =>
            modifier.id === IDS.sauceSweet
              ? { ...modifier, soldOut: { since: NOW.toISOString(), until: null } }
              : modifier,
          ),
        }
      : group,
  ),
});

function line(lineId: string, quantity = 1): OrderLine {
  const result = buildOrderLine(
    MENU,
    { productId: IDS.tea, variantId: null, modifiers: [], quantity, note: null },
    NOW,
    lineId,
  );
  if (!result.ok) {
    throw new Error('fixture line');
  }
  return result.line;
}

describe('cart edge cases', () => {
  it('counts a required group as exhausted when fewer options are left than its minimum', () => {
    const hotdog = STRICT.products.get(IDS.hotdog);
    expect(hotdog && getProductAvailability(STRICT, hotdog, NOW)).toMatchObject({
      isSoldOut: true,
      reason: 'required_group_sold_out',
    });
  });

  it('skips group ids missing from the snapshot', () => {
    expect(
      checkSelection(
        STRICT,
        {
          productId: IDS.hotdog,
          variantId: null,
          modifiers: [{ groupId: id(4040), modifierId: id(4041), quantity: 1 }],
          quantity: 1,
          note: null,
        },
        NOW,
      ).map((issue) => issue.code),
    ).toEqual(['product_sold_out', 'unknown_modifier', 'below_min']);
  });

  it('accepts a repeat exactly at maxRepeat and refuses 0', () => {
    const base = {
      productId: IDS.hotdog,
      variantId: null,
      quantity: 1,
      note: null,
    };
    const sauce = { groupId: IDS.sauce, modifierId: IDS.sauceHot, quantity: 1 };
    expect(
      checkSelection(
        MENU,
        {
          ...base,
          modifiers: [sauce, { groupId: IDS.topping, modifierId: IDS.cheese, quantity: 2 }],
        },
        NOW,
      ),
    ).toEqual([]);
    expect(
      checkSelection(
        MENU,
        {
          ...base,
          modifiers: [sauce, { groupId: IDS.topping, modifierId: IDS.cheese, quantity: 0 }],
        },
        NOW,
      ),
    ).toEqual([
      { code: 'invalid_modifier_quantity', groupId: IDS.topping, modifierId: IDS.cheese },
    ]);
  });

  it('does not add an option past the maximum through its quantity', () => {
    const topping = MENU.groups.get(IDS.topping);
    if (!topping) {
      throw new Error('fixture group');
    }
    let choices = toggleModifier(topping, [], IDS.cheese, NOW);
    choices = toggleModifier(topping, choices, IDS.sausage, NOW);
    expect(setModifierQuantity(topping, choices, IDS.onion, 1, NOW)).toEqual(choices);
    expect(toggleModifier(topping, choices, id(9999), NOW)).toEqual(choices);
  });

  it('opens a product without variants or defaults with an empty selection', () => {
    const tea = MENU.products.get(IDS.tea);
    expect(tea && getDefaultSelection(MENU, tea, NOW)).toEqual({
      productId: IDS.tea,
      variantId: null,
      modifiers: [],
      quantity: 1,
      note: null,
      openPrice: null,
    });
  });

  it('refuses invalid quantities and unknown lines', () => {
    expect(addLine(createCart(), { ...line(id(1)), quantity: 0 })).toEqual({
      ok: false,
      code: 'invalid_quantity',
    });
    expect(replaceLine(createCart(), id(1), line(id(2)))).toEqual({
      ok: false,
      code: 'line_not_found',
    });
    expect(removeLine(createCart(), id(1))).toEqual({ ok: false, code: 'line_not_found' });
  });

  it('leaves voided lines out of the product count and never merges into them', () => {
    const voided = { ...line(id(1), 2), status: 'voided' as const };
    const result = addLine({ lines: [voided], note: null }, line(id(2), 1));
    expect(result.ok && result.cart.lines.map((item) => item.id)).toEqual([id(1), id(2)]);
    expect(result.ok && getProductQuantity(result.cart, IDS.tea)).toBe(1);
  });

  it('does not change the cart it was given', () => {
    const cart = { lines: [line(id(1))], note: null };
    const before = JSON.stringify(cart);
    addLine(cart, line(id(2)));
    removeLine(cart, id(1));
    expect(JSON.stringify(cart)).toBe(before);
  });
});
