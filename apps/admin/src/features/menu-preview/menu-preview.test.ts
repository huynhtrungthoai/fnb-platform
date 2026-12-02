import { describe, expect, it } from 'vitest';

import { isSoldOutAt, previewSections, snapshotPriceRange } from './menu-preview';

import type { MenuSnapshot } from '@fnb/contract';

const id = (n: number) => `01930000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const category = (n: number, parentId: string | null, sortOrder: number) => ({
  id: id(n),
  parentId,
  name: { vi: `Nhóm ${n}` },
  imageMediaId: null,
  color: null,
  sortOrder,
});
const product = (
  n: number,
  categoryId: string,
  values: Partial<MenuSnapshot['products'][number]> = {},
) => ({
  id: id(100 + n),
  categoryId,
  sku: null,
  name: { vi: `Món ${n}` },
  nameSearch: `mon ${n}`,
  description: null,
  imageMediaId: null,
  kind: 'standard' as const,
  price: 30_000,
  unit: null,
  taxRatePercent: null,
  sortOrder: n,
  variants: [],
  modifierGroupIds: [],
  soldOut: null,
  ...values,
});

describe('menu preview', () => {
  it('lays out categories in order with their sub-categories, without empty ones', () => {
    const snapshot: MenuSnapshot = {
      branchId: id(900),
      version: 3,
      generatedAt: '2026-12-01T00:00:00.000Z',
      categories: [
        category(2, null, 1),
        category(1, null, 0),
        category(3, id(1), 0),
        category(4, null, 2),
      ],
      products: [product(1, id(3)), product(2, id(1)), product(3, id(2))],
      modifierGroups: [],
      notePresets: [],
    };
    const sections = previewSections(snapshot);
    expect(sections.map((section) => section.category.id)).toEqual([id(1), id(2)]);
    expect(sections[0]?.blocks.map((block) => block.category.id)).toEqual([id(1), id(3)]);
  });

  it('reads sold-out marks and price ranges', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    expect(isSoldOutAt(null, now)).toBe(false);
    expect(isSoldOutAt({ since: '2026-12-01T09:00:00.000Z', until: null }, now)).toBe(true);
    expect(
      isSoldOutAt({ since: '2026-12-01T09:00:00.000Z', until: '2026-12-01T09:30:00.000Z' }, now),
    ).toBe(false);
    expect(snapshotPriceRange(product(1, id(1), { kind: 'open_price', price: null }))).toBeNull();
    expect(
      snapshotPriceRange(
        product(1, id(1), {
          price: null,
          variants: [
            {
              id: id(201),
              name: { vi: 'M' },
              sku: null,
              price: 45_000,
              isDefault: true,
              sortOrder: 0,
            },
            {
              id: id(202),
              name: { vi: 'L' },
              sku: null,
              price: 55_000,
              isDefault: false,
              sortOrder: 1,
            },
          ],
        }),
      ),
    ).toEqual({ min: 45_000, max: 55_000 });
  });
});
