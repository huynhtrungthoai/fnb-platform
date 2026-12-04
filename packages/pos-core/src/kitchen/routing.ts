import type { KitchenRouting } from '@fnb/contract';

/** Where a product sits in the menu, as routing needs it. */
export interface MenuPlacement {
  /** Category of a product; null when the product is unknown (deleted since the sale). */
  categoryOf: (productId: string) => string | null;
  /** Parent of a category; null for a top-level or unknown category. */
  parentOf: (categoryId: string) => string | null;
}

/** Finds the station of each product of a branch (KDS-02). */
export interface KitchenRouter {
  /** Station a product goes to; null when it goes to no station. */
  stationOf: (productId: string) => string | null;
  /** Active stations in display order. */
  stationIds: readonly string[];
}

/**
 * Routing of a branch (KDS-02): the product's own route first, then its category's, then the
 * parent category's. Only active stations count; a product without a route is not sent to the
 * kitchen (13 "Định tuyến"). The POS and the API use the same rules, so the printed ticket and
 * the kitchen screen agree.
 */
export function createKitchenRouter(routing: KitchenRouting, menu: MenuPlacement): KitchenRouter {
  const active = routing.stations
    .filter((station) => station.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const activeIds = new Set(active.map((station) => station.id));
  const byProduct = new Map<string, string>();
  const byCategory = new Map<string, string>();
  for (const route of routing.routes) {
    if (!activeIds.has(route.stationId)) {
      continue;
    }
    if (route.productId) {
      byProduct.set(route.productId, route.stationId);
    } else if (route.categoryId) {
      byCategory.set(route.categoryId, route.stationId);
    }
  }
  return {
    stationIds: active.map((station) => station.id),
    stationOf: (productId) => {
      const own = byProduct.get(productId);
      if (own) {
        return own;
      }
      const categoryId = menu.categoryOf(productId);
      if (!categoryId) {
        return null;
      }
      const parentId = menu.parentOf(categoryId);
      return (
        byCategory.get(categoryId) ?? (parentId ? byCategory.get(parentId) : undefined) ?? null
      );
    },
  };
}

/** The lines one station receives. */
export interface StationLines<L> {
  stationId: string;
  lines: L[];
}

/**
 * Splits the lines of a paid order into one group per station (KDS-10), stations in display
 * order, lines in order. Lines routed nowhere are left out.
 */
export function splitByStation<L extends { productId: string }>(
  lines: readonly L[],
  router: KitchenRouter,
): StationLines<L>[] {
  const groups = new Map<string, L[]>();
  for (const line of lines) {
    const stationId = router.stationOf(line.productId);
    if (stationId) {
      groups.set(stationId, [...(groups.get(stationId) ?? []), line]);
    }
  }
  return router.stationIds.flatMap((stationId) => {
    const group = groups.get(stationId);
    return group ? [{ stationId, lines: group }] : [];
  });
}
