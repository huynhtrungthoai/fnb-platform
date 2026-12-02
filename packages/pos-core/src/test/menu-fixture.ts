/** A small POS menu used by the unit tests. Vietnamese names are sample data. */
import { createMenuIndex } from '../cart/menu.js';

import type { MenuSnapshot } from '@fnb/contract';

/** A valid UUID v7 built from a number, so tests read as `id(12)`. */
export function id(n: number): string {
  return `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
}

export const NOW = new Date('2026-12-01T05:00:00.000Z');
const PAST = '2026-12-01T04:00:00.000Z';
const FUTURE = '2026-12-01T17:00:00.000Z';

export const IDS = {
  hotdog: id(1),
  burger: id(2),
  burgerM: id(21),
  burgerL: id(22),
  tea: id(3),
  fish: id(4),
  soldOut: id(5),
  reopened: id(6),
  wings: id(7),
  noPrice: id(8),
  sauce: id(100),
  sauceHot: id(101),
  sauceSweet: id(102),
  topping: id(110),
  cheese: id(111),
  sausage: id(112),
  onion: id(113),
  wingSauce: id(120),
  wingHot: id(121),
  wingBbq: id(122),
} as const;

const base = {
  categoryId: id(900),
  sku: null,
  description: null,
  imageMediaId: null,
  unit: null,
  taxRatePercent: null,
  sortOrder: 0,
  soldOut: null,
};

export const SNAPSHOT: MenuSnapshot = {
  branchId: id(800),
  version: 7,
  generatedAt: '2026-12-01T03:00:00.000Z',
  categories: [],
  products: [
    {
      ...base,
      id: IDS.hotdog,
      name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
      nameSearch: 'hotdog pho mai cheese hotdog',
      kind: 'standard',
      price: 45_000,
      variants: [],
      modifierGroupIds: [IDS.sauce, IDS.topping],
    },
    {
      ...base,
      id: IDS.burger,
      name: { vi: 'Burger bò', en: 'Beef burger' },
      nameSearch: 'burger bo beef burger',
      kind: 'standard',
      price: null,
      variants: [
        {
          id: IDS.burgerM,
          name: { vi: 'Vừa' },
          sku: null,
          price: 59_000,
          isDefault: false,
          sortOrder: 0,
        },
        {
          id: IDS.burgerL,
          name: { vi: 'Lớn' },
          sku: null,
          price: 69_000,
          isDefault: true,
          sortOrder: 1,
        },
      ],
      modifierGroupIds: [],
    },
    {
      ...base,
      id: IDS.tea,
      name: { vi: 'Trà đào cam sả' },
      nameSearch: 'tra dao cam sa',
      kind: 'standard',
      price: 29_000,
      taxRatePercent: 8,
      variants: [],
      modifierGroupIds: [],
    },
    {
      ...base,
      id: IDS.fish,
      name: { vi: 'Cá theo cân' },
      nameSearch: 'ca theo can',
      kind: 'open_price',
      price: null,
      variants: [],
      modifierGroupIds: [],
    },
    {
      ...base,
      id: IDS.soldOut,
      name: { vi: 'Gà viên' },
      nameSearch: 'ga vien',
      kind: 'standard',
      price: 32_000,
      variants: [],
      modifierGroupIds: [],
      soldOut: { since: PAST, until: null },
    },
    {
      ...base,
      id: IDS.reopened,
      name: { vi: 'Khoai tây chiên' },
      nameSearch: 'khoai tay chien',
      kind: 'standard',
      price: 25_000,
      variants: [],
      modifierGroupIds: [],
      soldOut: { since: '2026-11-30T05:00:00.000Z', until: PAST },
    },
    {
      ...base,
      id: IDS.wings,
      name: { vi: 'Cánh gà' },
      nameSearch: 'canh ga',
      kind: 'standard',
      price: 49_000,
      variants: [],
      modifierGroupIds: [IDS.wingSauce],
    },
    {
      ...base,
      id: IDS.noPrice,
      name: { vi: 'Món lỗi giá' },
      nameSearch: 'mon loi gia',
      kind: 'standard',
      price: null,
      variants: [],
      modifierGroupIds: [],
    },
  ],
  modifierGroups: [
    {
      id: IDS.sauce,
      name: { vi: 'Sốt' },
      minSelect: 1,
      maxSelect: 1,
      maxRepeat: 1,
      modifiers: [
        {
          id: IDS.sauceHot,
          name: { vi: 'Sốt cay' },
          priceDelta: 0,
          isDefault: false,
          sortOrder: 0,
          soldOut: null,
        },
        {
          id: IDS.sauceSweet,
          name: { vi: 'Sốt ngọt' },
          priceDelta: 0,
          isDefault: false,
          sortOrder: 1,
          soldOut: null,
        },
      ],
    },
    {
      id: IDS.topping,
      name: { vi: 'Thêm' },
      minSelect: 0,
      maxSelect: 2,
      maxRepeat: 2,
      modifiers: [
        {
          id: IDS.cheese,
          name: { vi: 'Phô mai' },
          priceDelta: 10_000,
          isDefault: true,
          sortOrder: 0,
          soldOut: null,
        },
        {
          id: IDS.sausage,
          name: { vi: 'Xúc xích' },
          priceDelta: 15_000,
          isDefault: false,
          sortOrder: 1,
          soldOut: null,
        },
        {
          id: IDS.onion,
          name: { vi: 'Hành phi' },
          priceDelta: 5_000,
          isDefault: true,
          sortOrder: 2,
          soldOut: { since: PAST, until: FUTURE },
        },
      ],
    },
    {
      id: IDS.wingSauce,
      name: { vi: 'Sốt cánh gà' },
      minSelect: 1,
      maxSelect: 1,
      maxRepeat: 1,
      modifiers: [
        {
          id: IDS.wingHot,
          name: { vi: 'Cay' },
          priceDelta: 0,
          isDefault: true,
          sortOrder: 0,
          soldOut: { since: PAST, until: FUTURE },
        },
        {
          id: IDS.wingBbq,
          name: { vi: 'BBQ' },
          priceDelta: 0,
          isDefault: false,
          sortOrder: 1,
          soldOut: { since: PAST, until: null },
        },
      ],
    },
  ],
  notePresets: [],
};

export const MENU = createMenuIndex(SNAPSHOT);
