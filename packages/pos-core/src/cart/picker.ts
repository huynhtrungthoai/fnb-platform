import { isModifierAvailable } from './availability.js';
import { getProductGroups } from './menu.js';

import type { MenuIndex, MenuModifierGroup, MenuProduct } from './menu.js';
import type { ModifierChoice, ProductSelection } from './selection.js';

/**
 * The selection the dialog opens with (12, "Thêm món vào đơn"): the default variant (else the
 * first), options marked default that are still available, quantity 1.
 */
export function getDefaultSelection(
  menu: MenuIndex,
  product: MenuProduct,
  now: Date,
): ProductSelection {
  const variants = product.variants ?? [];
  const variant = variants.find((item) => item.isDefault) ?? variants[0];
  const modifiers: ModifierChoice[] = [];
  for (const group of getProductGroups(menu, product)) {
    const defaults = group.modifiers
      .filter((modifier) => modifier.isDefault && isModifierAvailable(modifier, now))
      .slice(0, group.maxSelect);
    for (const modifier of defaults) {
      modifiers.push({ groupId: group.id, modifierId: modifier.id, quantity: 1 });
    }
  }
  return {
    productId: product.id,
    variantId: variant?.id ?? null,
    modifiers,
    quantity: 1,
    note: null,
    openPrice: null,
  };
}

/** How a group of the dialog stands. */
export interface GroupState {
  /** Distinct options chosen. */
  selectedCount: number;
  /** Options still needed to reach the minimum; 0 when satisfied. */
  missing: number;
  /** The maximum is reached: options not chosen are disabled (12). */
  isFull: boolean;
}

/** State of one group for the given choices. */
export function getGroupState(
  group: MenuModifierGroup,
  choices: readonly ModifierChoice[],
): GroupState {
  const selectedCount = choices.filter((choice) => choice.groupId === group.id).length;
  return {
    selectedCount,
    missing: Math.max(0, group.minSelect - selectedCount),
    isFull: selectedCount >= group.maxSelect,
  };
}

/**
 * Taps an option (12, "Thêm món vào đơn"). Sold-out options do nothing. In a pick-one group
 * another option replaces the current one, and tapping the chosen option clears it only when
 * the group is optional. In a pick-many group the tap adds or removes the option; once the
 * maximum is reached the others do nothing.
 */
export function toggleModifier(
  group: MenuModifierGroup,
  choices: readonly ModifierChoice[],
  modifierId: string,
  now: Date,
): ModifierChoice[] {
  const modifier = group.modifiers.find((item) => item.id === modifierId);
  const current = [...choices];
  if (!modifier || !isModifierAvailable(modifier, now)) {
    return current;
  }
  const isChosen = current.some(
    (choice) => choice.groupId === group.id && choice.modifierId === modifierId,
  );
  const others = current.filter((choice) => choice.groupId !== group.id);
  const inGroup = current.filter((choice) => choice.groupId === group.id);

  if (isChosen) {
    if (group.maxSelect === 1 && group.minSelect >= 1) {
      return current;
    }
    return current.filter(
      (choice) => !(choice.groupId === group.id && choice.modifierId === modifierId),
    );
  }
  const added: ModifierChoice = { groupId: group.id, modifierId, quantity: 1 };
  if (group.maxSelect === 1) {
    return [...others, added];
  }
  return inGroup.length >= group.maxSelect ? current : [...current, added];
}

/**
 * Sets how many times an option is chosen (MENU-22), clamped to 0 … `maxRepeat`; 0 removes
 * it. A new option is only added while the group is below its maximum.
 */
export function setModifierQuantity(
  group: MenuModifierGroup,
  choices: readonly ModifierChoice[],
  modifierId: string,
  quantity: number,
  now: Date,
): ModifierChoice[] {
  const clamped = Math.min(Math.max(Math.trunc(quantity), 0), group.maxRepeat);
  const isTarget = (choice: ModifierChoice) =>
    choice.groupId === group.id && choice.modifierId === modifierId;
  const existing = choices.find(isTarget);
  if (clamped === 0) {
    return choices.filter((choice) => !isTarget(choice));
  }
  if (existing) {
    return choices.map((choice) => (isTarget(choice) ? { ...choice, quantity: clamped } : choice));
  }
  const added = toggleModifier(group, choices, modifierId, now);
  return added.map((choice) => (isTarget(choice) ? { ...choice, quantity: clamped } : choice));
}
