import { localize } from '@fnb/i18n';
import { getProductAvailability, requiresPicker } from '@fnb/pos-core';

import type { Locale, MenuSnapshot } from '@fnb/contract';
import type { MenuIndex, MenuProduct } from '@fnb/pos-core';

/** Folds Vietnamese text for search: no accents, `đ` as `d`, lower case (like `nameSearch`). */
export function foldSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

/** Lowest price a product can sell at (variant or product price); null when it has none. */
export function startingPrice(product: MenuProduct): number | null {
  const prices = (product.variants ?? []).map((variant) => variant.price);
  if (prices.length > 0) {
    return Math.min(...prices);
  }
  return product.price ?? null;
}

/** A product as the sale grid shows it. */
export interface SaleProduct {
  product: MenuProduct;
  name: string;
  price: number | null;
  /** "From …": the price depends on what is picked. */
  isFromPrice: boolean;
  isSoldOut: boolean;
  needsPicker: boolean;
}

/** Products of the grid (POS-01): a category or every product, filtered by name or code. */
export function listSaleProducts(
  snapshot: MenuSnapshot | null,
  menu: MenuIndex | null,
  options: { categoryId: string | null; search: string; locale: Locale; now: Date },
): SaleProduct[] {
  if (!snapshot || !menu) {
    return [];
  }
  const term = foldSearchText(options.search);
  const categoryOrder = new Map(
    (snapshot.categories ?? []).map((category) => [category.id, category.sortOrder]),
  );
  return (snapshot.products ?? [])
    .filter((product) => {
      if (term !== '') {
        return (
          product.nameSearch.includes(term) ||
          foldSearchText(localize(product.name, options.locale)).includes(term) ||
          foldSearchText(product.sku ?? '').includes(term)
        );
      }
      return options.categoryId === null || product.categoryId === options.categoryId;
    })
    .sort(
      (a, b) =>
        (categoryOrder.get(a.categoryId) ?? 0) - (categoryOrder.get(b.categoryId) ?? 0) ||
        a.sortOrder - b.sortOrder,
    )
    .map((product) => {
      const needsPicker = requiresPicker(product);
      return {
        product,
        name: localize(product.name, options.locale),
        price: startingPrice(product),
        isFromPrice: needsPicker && product.kind !== 'open_price',
        isSoldOut: getProductAvailability(menu, product, options.now).isSoldOut,
        needsPicker,
      };
    });
}
