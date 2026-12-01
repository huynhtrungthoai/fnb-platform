import type { BranchMenu, UpdateBranchMenu } from '@fnb/contract';

/**
 * Unsaved edits of one branch's prices and selling switches (TD3). A key present means the user
 * changed it; `null` price means "back to the shared price".
 */
export interface BranchPriceDraft {
  productPrices: Readonly<Record<string, number | null>>;
  productEnabled: Readonly<Record<string, boolean>>;
  variantPrices: Readonly<Record<string, number | null>>;
  modifierPrices: Readonly<Record<string, number | null>>;
}

export const EMPTY_DRAFT: BranchPriceDraft = {
  productPrices: {},
  productEnabled: {},
  variantPrices: {},
  modifierPrices: {},
};

/** The saved settings of a branch, looked up by id. */
export interface SavedBranchMenu {
  productPrice: (id: string) => number | null;
  isEnabled: (id: string) => boolean;
  variantPrice: (id: string) => number | null;
  modifierPrice: (id: string) => number | null;
}

/** Indexes a branch's settings; items not listed sell with the shared settings. */
export function savedBranchMenu(menu: BranchMenu | undefined): SavedBranchMenu {
  const products = new Map((menu?.products ?? []).map((row) => [row.productId, row]));
  const variants = new Map((menu?.variants ?? []).map((row) => [row.variantId, row.price]));
  const modifiers = new Map((menu?.modifiers ?? []).map((row) => [row.modifierId, row.price]));
  return {
    productPrice: (id) => products.get(id)?.price ?? null,
    isEnabled: (id) => products.get(id)?.isEnabled ?? true,
    variantPrice: (id) => variants.get(id) ?? null,
    modifierPrice: (id) => modifiers.get(id) ?? null,
  };
}

/** Sets one edit; an edit back to the saved value is dropped, so it no longer counts. */
export function setDraftValue<K extends keyof BranchPriceDraft>(
  draft: BranchPriceDraft,
  key: K,
  id: string,
  value: BranchPriceDraft[K][string],
  saved: BranchPriceDraft[K][string],
): BranchPriceDraft {
  const next = Object.fromEntries(
    Object.entries(draft[key]).filter(([other]) => other !== id),
  ) as Record<string, unknown>;
  if (value !== saved) {
    next[id] = value;
  }
  return { ...draft, [key]: next };
}

/** How many items have unsaved edits. */
export function draftCount(draft: BranchPriceDraft): number {
  const products = new Set([
    ...Object.keys(draft.productPrices),
    ...Object.keys(draft.productEnabled),
  ]);
  return (
    products.size +
    Object.keys(draft.variantPrices).length +
    Object.keys(draft.modifierPrices).length
  );
}

/** Body of `PATCH /branches/:branchId/menu` with only the edited items. */
export function draftToUpdate(draft: BranchPriceDraft): UpdateBranchMenu {
  const productIds = new Set([
    ...Object.keys(draft.productPrices),
    ...Object.keys(draft.productEnabled),
  ]);
  return {
    products: [...productIds].map((productId) => ({
      productId,
      ...(productId in draft.productPrices
        ? { price: draft.productPrices[productId] ?? null }
        : {}),
      ...(productId in draft.productEnabled
        ? { isEnabled: draft.productEnabled[productId] ?? true }
        : {}),
    })),
    variants: Object.entries(draft.variantPrices).map(([variantId, price]) => ({
      variantId,
      price,
    })),
    modifiers: Object.entries(draft.modifierPrices).map(([modifierId, price]) => ({
      modifierId,
      price,
    })),
  };
}
