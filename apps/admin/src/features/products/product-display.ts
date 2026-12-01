import type { Product } from '@fnb/contract';

/** How a product sells at the working branch, most serious first (TD list, MENU-15, 30, 32). */
export type ProductStatus = 'inactive' | 'disabled' | 'soldOut' | 'available';

/** Status of a product at the branch the list was asked for. */
export function productStatus(product: Product): ProductStatus {
  if (!product.isActive) {
    return 'inactive';
  }
  if (product.atBranch?.isEnabled === false) {
    return 'disabled';
  }
  return product.atBranch?.soldOut ? 'soldOut' : 'available';
}

/**
 * Price range at the branch: the branch's own price where it has one, the shared price
 * otherwise (MENU-31). Null for an open-price product, priced at sale.
 */
export function productPriceRange(product: Product): { min: number; max: number } | null {
  if (product.kind === 'open_price') {
    return null;
  }
  const prices =
    product.variants.length > 0
      ? product.variants.map(
          (variant) => product.atBranch?.variantPrices[variant.id] ?? variant.price,
        )
      : [product.atBranch?.price ?? product.price].filter(
          (price): price is number => price !== null,
        );
  if (prices.length === 0) {
    return null;
  }
  return { min: Math.min(...prices), max: Math.max(...prices) };
}
