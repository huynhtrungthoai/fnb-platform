import type { MenuSnapshot } from '@fnb/contract';

/** A product of the POS menu snapshot. */
export type MenuProduct = MenuSnapshot['products'][number];

/** A variant of a product of the snapshot. */
export type MenuVariant = MenuProduct['variants'][number];

/** A modifier group of the snapshot. */
export type MenuModifierGroup = MenuSnapshot['modifierGroups'][number];

/** An option of a modifier group of the snapshot. */
export type MenuModifier = MenuModifierGroup['modifiers'][number];

/** The snapshot indexed by id, built once per snapshot version. */
export interface MenuIndex {
  version: number;
  products: ReadonlyMap<string, MenuProduct>;
  groups: ReadonlyMap<string, MenuModifierGroup>;
}

/** Indexes a menu snapshot by product and modifier group id. */
export function createMenuIndex(snapshot: MenuSnapshot): MenuIndex {
  return {
    version: snapshot.version,
    products: new Map((snapshot.products ?? []).map((product) => [product.id, product])),
    groups: new Map((snapshot.modifierGroups ?? []).map((group) => [group.id, group])),
  };
}

/** The modifier groups of a product, in the product's order; unknown ids are skipped. */
export function getProductGroups(menu: MenuIndex, product: MenuProduct): MenuModifierGroup[] {
  const groups: MenuModifierGroup[] = [];
  for (const groupId of product.modifierGroupIds ?? []) {
    const group = menu.groups.get(groupId);
    if (group) {
      groups.push(group);
    }
  }
  return groups;
}
