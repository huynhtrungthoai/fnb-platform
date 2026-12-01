import { getProductGroups } from './menu.js';

import type { MenuIndex, MenuModifier, MenuModifierGroup, MenuProduct } from './menu.js';
import type { SoldOut } from '@fnb/contract';

/**
 * Whether a sold-out mark is in force at `now` (MENU-24, 32): a mark without `until` waits to
 * be reopened by hand; one with `until` ends at the start of the next business day.
 */
export function isSoldOutAt(mark: SoldOut | null | undefined, now: Date): boolean {
  if (!mark) {
    return false;
  }
  if (mark.until === null) {
    return true;
  }
  return new Date(mark.until).getTime() > now.getTime();
}

/** Whether an option can be chosen at `now`. */
export function isModifierAvailable(modifier: MenuModifier, now: Date): boolean {
  return !isSoldOutAt(modifier.soldOut, now);
}

/** True when a required group (min ≥ 1) cannot be satisfied with the options still available. */
export function isGroupExhausted(group: MenuModifierGroup, now: Date): boolean {
  if (group.minSelect < 1) {
    return false;
  }
  const available = group.modifiers.filter((modifier) => isModifierAvailable(modifier, now));
  return available.length < group.minSelect;
}

/** Why a product cannot be sold right now. */
export type SoldOutReason = 'marked' | 'required_group_sold_out';

/** Whether a product sells at `now`, and why not. */
export interface ProductAvailability {
  isSoldOut: boolean;
  reason: SoldOutReason | null;
  /** The required groups that ran out of options, for the label on the product tile. */
  exhaustedGroupIds: string[];
}

/**
 * Availability of a product at `now`. Besides its own mark, a product whose required group has
 * too few options left counts as sold out (11, "Quy tắc nghiệp vụ"); this is computed, never
 * stored, so the product sells again as soon as an option comes back.
 */
export function getProductAvailability(
  menu: MenuIndex,
  product: MenuProduct,
  now: Date,
): ProductAvailability {
  const exhaustedGroupIds = getProductGroups(menu, product)
    .filter((group) => isGroupExhausted(group, now))
    .map((group) => group.id);
  if (isSoldOutAt(product.soldOut, now)) {
    return { isSoldOut: true, reason: 'marked', exhaustedGroupIds };
  }
  if (exhaustedGroupIds.length > 0) {
    return { isSoldOut: true, reason: 'required_group_sold_out', exhaustedGroupIds };
  }
  return { isSoldOut: false, reason: null, exhaustedGroupIds };
}
