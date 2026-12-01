import type { MenuSnapshot, SoldOut } from '@fnb/contract';

type SnapshotProduct = MenuSnapshot['products'][number];
type SnapshotCategory = MenuSnapshot['categories'][number];

/** One tab of the preview: a top-level category and its products, sub-categories after. */
export interface PreviewSection {
  category: SnapshotCategory;
  /** Products filed directly under the category, then one block per sub-category. */
  blocks: { category: SnapshotCategory; products: SnapshotProduct[] }[];
}

/**
 * Groups the snapshot the way POS lays it out: top-level categories in order, each with its own
 * products, then its sub-categories (MENU-03). Empty categories are left out.
 */
export function previewSections(snapshot: MenuSnapshot): PreviewSection[] {
  const bySort = <T extends { sortOrder: number }>(rows: readonly T[]) =>
    [...rows].sort((a, b) => a.sortOrder - b.sortOrder);
  const productsOf = (categoryId: string) =>
    bySort(snapshot.products.filter((product) => product.categoryId === categoryId));
  return bySort(snapshot.categories.filter((category) => category.parentId === null))
    .map((category) => ({
      category,
      blocks: [
        { category, products: productsOf(category.id) },
        ...bySort(snapshot.categories.filter((child) => child.parentId === category.id)).map(
          (child) => ({ category: child, products: productsOf(child.id) }),
        ),
      ].filter((block) => block.products.length > 0),
    }))
    .filter((section) => section.blocks.length > 0);
}

/** True while a sold-out mark is in force: no end, or an end still ahead (MENU-32). */
export function isSoldOutAt(soldOut: SoldOut | null, now: Date): boolean {
  return soldOut !== null && (soldOut.until === null || new Date(soldOut.until) > now);
}

/** Lowest and highest price at the branch; null for a product priced at sale. */
export function snapshotPriceRange(product: SnapshotProduct): { min: number; max: number } | null {
  const prices =
    product.variants.length > 0
      ? product.variants.map((variant) => variant.price)
      : product.price === null
        ? []
        : [product.price];
  return prices.length === 0 ? null : { min: Math.min(...prices), max: Math.max(...prices) };
}
