import { createKitchenRouter } from '@fnb/pos-core';

import type { KitchenRoute, KitchenRouting, MenuSnapshot } from '@fnb/contract';

/** Choice of a category with no station of its own. */
export const NO_STATION = 'none';
/** Choice of a product that follows its category. */
export const INHERIT = 'inherit';

/** What the routing table edits: the chosen station of each category and product. */
export type RoutingDraft = Record<string, string>;

/** The draft of saved routes: every target with its station. */
export function draftOf(routing: KitchenRouting | undefined): RoutingDraft {
  const draft: RoutingDraft = {};
  for (const route of routing?.routes ?? []) {
    const target = route.categoryId ?? route.productId;
    if (target) {
      draft[target] = route.stationId;
    }
  }
  return draft;
}

/** The routes to save from a draft (`PUT /kitchen/routes`), stations still alive only. */
export function routesOf(
  draft: RoutingDraft,
  menu: Pick<MenuSnapshot, 'categories' | 'products'>,
  stationIds: ReadonlySet<string>,
): KitchenRoute[] {
  const categoryIds = new Set(menu.categories.map((category) => category.id));
  const productIds = new Set(menu.products.map((product) => product.id));
  return Object.entries(draft).flatMap(([target, stationId]): KitchenRoute[] => {
    if (!stationIds.has(stationId)) {
      return [];
    }
    if (categoryIds.has(target)) {
      return [{ stationId, categoryId: target, productId: null }];
    }
    return productIds.has(target) ? [{ stationId, categoryId: null, productId: target }] : [];
  });
}

/** Station each product would go to with the draft, by the same rules the POS uses (KDS-02). */
export function effectiveStations(
  draft: RoutingDraft,
  routing: KitchenRouting,
  menu: Pick<MenuSnapshot, 'categories' | 'products'>,
): Map<string, string | null> {
  const parentOf = new Map(menu.categories.map((category) => [category.id, category.parentId]));
  const categoryOf = new Map(menu.products.map((product) => [product.id, product.categoryId]));
  const ids = new Set(routing.stations.map((station) => station.id));
  const router = createKitchenRouter(
    { stations: routing.stations, routes: routesOf(draft, menu, ids) },
    {
      categoryOf: (productId) => categoryOf.get(productId) ?? null,
      parentOf: (categoryId) => parentOf.get(categoryId) ?? null,
    },
  );
  return new Map(menu.products.map((product) => [product.id, router.stationOf(product.id)]));
}
