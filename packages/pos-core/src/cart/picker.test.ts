import { describe, expect, it } from 'vitest';

import { IDS, MENU, NOW } from '../test/menu-fixture.js';
import {
  getDefaultSelection,
  getGroupState,
  setModifierQuantity,
  toggleModifier,
} from './picker.js';

import type { ModifierChoice } from './selection.js';

function group(groupId: string) {
  const found = MENU.groups.get(groupId);
  if (!found) {
    throw new Error(`fixture group ${groupId} missing`);
  }
  return found;
}

describe('getDefaultSelection', () => {
  it('picks the default variant and available default options', () => {
    const burger = MENU.products.get(IDS.burger);
    const hotdog = MENU.products.get(IDS.hotdog);
    expect(burger && getDefaultSelection(MENU, burger, NOW).variantId).toBe(IDS.burgerL);
    // Onion is a default too but sold out until tomorrow.
    expect(hotdog && getDefaultSelection(MENU, hotdog, NOW).modifiers).toEqual([
      { groupId: IDS.topping, modifierId: IDS.cheese, quantity: 1 },
    ]);
  });
});

describe('toggleModifier', () => {
  const sauce = group(IDS.sauce);
  const topping = group(IDS.topping);

  it('swaps in a pick-one group and keeps a required choice', () => {
    let choices: ModifierChoice[] = toggleModifier(sauce, [], IDS.sauceHot, NOW);
    choices = toggleModifier(sauce, choices, IDS.sauceSweet, NOW);
    expect(choices).toEqual([{ groupId: IDS.sauce, modifierId: IDS.sauceSweet, quantity: 1 }]);
    expect(toggleModifier(sauce, choices, IDS.sauceSweet, NOW)).toEqual(choices);
  });

  it('adds and removes in a pick-many group up to the maximum', () => {
    let choices = toggleModifier(topping, [], IDS.cheese, NOW);
    choices = toggleModifier(topping, choices, IDS.sausage, NOW);
    expect(getGroupState(topping, choices)).toEqual({ selectedCount: 2, missing: 0, isFull: true });
    choices = toggleModifier(topping, choices, IDS.cheese, NOW);
    expect(choices).toEqual([{ groupId: IDS.topping, modifierId: IDS.sausage, quantity: 1 }]);
  });

  it('ignores sold-out options', () => {
    expect(toggleModifier(topping, [], IDS.onion, NOW)).toEqual([]);
  });

  it('reports what a required group still misses', () => {
    expect(getGroupState(sauce, [])).toEqual({ selectedCount: 0, missing: 1, isFull: false });
  });
});

describe('setModifierQuantity', () => {
  const topping = group(IDS.topping);

  it('clamps repeats to maxRepeat and removes at 0', () => {
    let choices = setModifierQuantity(topping, [], IDS.cheese, 5, NOW);
    expect(choices).toEqual([{ groupId: IDS.topping, modifierId: IDS.cheese, quantity: 2 }]);
    choices = setModifierQuantity(topping, choices, IDS.cheese, 0, NOW);
    expect(choices).toEqual([]);
  });
});
