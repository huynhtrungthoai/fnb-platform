import { describe, expect, it } from 'vitest';

import { createKitchenRouter, splitByStation } from './routing.js';

import type { KitchenRouting, KitchenStation } from '@fnb/contract';

const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const station = (n: number, patch: Partial<KitchenStation> = {}): KitchenStation => ({
  id: id(n),
  branchId: id(900),
  name: { vi: `Trạm ${String(n)}` },
  receiveMode: 'both',
  warnMinutes: 8,
  overdueMinutes: 12,
  sortOrder: n,
  isActive: true,
  updatedAt: '2026-12-04T00:00:00.000Z',
  ...patch,
});

const HOT = id(1);
const BAR = id(2);
const COLD = id(3);
// Categories: 100 Hotdog, 200 Drinks with child 201 Tea; products 10, 11 hotdogs, 20 tea, 30 snack.
const CATEGORY_OF: Record<string, string> = {
  [id(10)]: id(100),
  [id(11)]: id(100),
  [id(20)]: id(201),
  [id(30)]: id(300),
};
const PARENT_OF: Record<string, string> = { [id(201)]: id(200) };
const menu = {
  categoryOf: (productId: string) => CATEGORY_OF[productId] ?? null,
  parentOf: (categoryId: string) => PARENT_OF[categoryId] ?? null,
};

const ROUTING: KitchenRouting = {
  stations: [station(2), station(1), station(3, { isActive: false })],
  routes: [
    { stationId: HOT, categoryId: id(100), productId: null },
    { stationId: BAR, categoryId: id(200), productId: null },
    { stationId: BAR, categoryId: null, productId: id(11) },
    { stationId: COLD, categoryId: id(300), productId: null },
  ],
};

describe('kitchen routing (KDS-02)', () => {
  const router = createKitchenRouter(ROUTING, menu);

  it('prefers the product, then its category, then the parent category', () => {
    expect(router.stationOf(id(10))).toBe(HOT);
    expect(router.stationOf(id(11))).toBe(BAR);
    expect(router.stationOf(id(20))).toBe(BAR);
  });

  it('sends nothing for an inactive station, an unrouted or an unknown product', () => {
    expect(router.stationOf(id(30))).toBeNull();
    expect(router.stationOf(id(99))).toBeNull();
    expect(router.stationIds).toEqual([HOT, BAR]);
  });

  it('splits lines per station in station order and keeps the line order', () => {
    const lines = [
      { id: 'a', productId: id(20) },
      { id: 'b', productId: id(10) },
      { id: 'c', productId: id(30) },
      { id: 'd', productId: id(11) },
      { id: 'e', productId: id(10) },
    ];
    expect(splitByStation(lines, router)).toEqual([
      { stationId: HOT, lines: [lines[1], lines[4]] },
      { stationId: BAR, lines: [lines[0], lines[3]] },
    ]);
    expect(splitByStation([], router)).toEqual([]);
  });
});
