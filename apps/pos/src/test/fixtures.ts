/** Sample data of the POS tests. Vietnamese names are sample data. */
import { createHmac } from 'node:crypto';

import { argon2id } from 'hash-wasm';

import type { MenuSnapshot, OfflinePin, SnapshotStaff, SyncSnapshot } from '@fnb/contract';

/** A valid UUID v7 built from a number. */
export function id(n: number): string {
  return `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
}

export const IDS = {
  branch: id(800),
  device: id(801),
  cashier: id(1),
  manager: id(2),
  locked: id(3),
  category: id(900),
  drinks: id(901),
  hotdog: id(10),
  burger: id(11),
  burgerM: id(111),
  burgerL: id(112),
  tea: id(12),
  fish: id(13),
  fries: id(14),
  sauce: id(100),
  sauceHot: id(101),
  sauceSweet: id(102),
  topping: id(110),
  cheese: id(1101),
  sausage: id(1102),
} as const;

export const DEVICE_SECRET = 'device-secret-for-tests';

/** Offline PIN data as the server builds it, with cheap Argon2 settings. */
export async function makeOfflinePin(
  pin: string,
  secret: string = DEVICE_SECRET,
): Promise<OfflinePin> {
  const salt = new Uint8Array(16).fill(7);
  const raw = await argon2id({
    password: pin,
    salt,
    parallelism: 1,
    iterations: 1,
    memorySize: 64,
    hashLength: 32,
    outputType: 'binary',
  });
  return {
    algorithm: 'argon2id',
    version: 19,
    memoryCost: 64,
    timeCost: 1,
    parallelism: 1,
    salt: Buffer.from(salt).toString('base64').replace(/=+$/, ''),
    keyedHash: createHmac('sha256', secret).update(raw).digest('base64url'),
  };
}

const base = {
  categoryId: IDS.category,
  sku: null,
  description: null,
  imageMediaId: null,
  unit: null,
  taxRatePercent: null,
  sortOrder: 0,
  soldOut: null,
};

export const MENU: MenuSnapshot = {
  branchId: IDS.branch,
  version: 7,
  generatedAt: '2026-12-01T03:00:00.000Z',
  categories: [
    {
      id: IDS.category,
      parentId: null,
      name: { vi: 'Món chính', en: 'Mains' },
      imageMediaId: null,
      color: null,
      sortOrder: 0,
    },
    {
      id: IDS.drinks,
      parentId: null,
      name: { vi: 'Đồ uống', en: 'Drinks' },
      imageMediaId: null,
      color: null,
      sortOrder: 1,
    },
  ],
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
      categoryId: IDS.drinks,
      name: { vi: 'Trà đào cam sả' },
      nameSearch: 'tra dao cam sa',
      kind: 'standard',
      price: 29_000,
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
      id: IDS.fries,
      name: { vi: 'Khoai tây chiên' },
      nameSearch: 'khoai tay chien',
      kind: 'standard',
      price: 25_000,
      variants: [],
      modifierGroupIds: [],
      soldOut: { since: '2026-11-30T05:00:00.000Z', until: null },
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
          isDefault: false,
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
      ],
    },
  ],
  notePresets: [
    { id: id(900), name: { vi: 'Ít cay', en: 'Less spicy' } },
    { id: id(901), name: { vi: 'Không hành', en: 'No onion' } },
  ],
};

const ALL_POS_PERMISSIONS = [
  'order.create',
  'order.view',
  'order.print_bill',
  'order.reprint',
  'order.open_drawer',
  'payment.take',
  'printer.manage',
  'cash.open_session',
  'cash.close_session',
  'cash.pay_in_out',
] as const;

/** A person of the snapshot; `pin` defaults to none. */
export function makeStaff(patch: Partial<SnapshotStaff> = {}): SnapshotStaff {
  return {
    userId: IDS.cashier,
    fullName: 'Nguyễn Lan',
    avatarMediaId: null,
    isLocked: false,
    mustChangePin: false,
    roleId: id(700),
    roleName: { vi: 'Thu ngân', en: 'Cashier' },
    permissions: [...ALL_POS_PERMISSIONS],
    limits: { maxDiscountPercent: 10, maxPayOutAmount: 500_000, maxRefundAmount: null },
    pin: null,
    ...patch,
  };
}

/** A snapshot generated at `generatedAt`, valid 72 hours. */
export function makeSnapshot(patch: Partial<SyncSnapshot> = {}): SyncSnapshot {
  const generatedAt = patch.generatedAt ?? '2026-12-02T01:00:00.000Z';
  return {
    generatedAt,
    expiresAt: new Date(new Date(generatedAt).getTime() + 72 * 3_600_000).toISOString(),
    calcVersion: 1,
    branch: { id: IDS.branch, code: 'Q1', name: 'Quận 1', isActive: true },
    settings: {
      branchId: IDS.branch,
      timezone: 'Asia/Ho_Chi_Minh',
      openTime: '10:00',
      closeTime: '22:00',
      dayCutoffTime: '00:00',
      taxRatePercent: 0,
      serviceChargePercent: 0,
      cashRoundingStep: 1000,
      receipt: {
        businessName: 'Banhkepchonong',
        address: '12 Lê Lợi',
        phone: null,
        taxCode: null,
        footer: null,
      },
      bankAccount: null,
      pendingDayCutoffTime: null,
      pendingDayCutoffFrom: null,
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    device: { id: IDS.device, code: 'Q1-P01', kind: 'pos' },
    menu: MENU,
    staff: [makeStaff()],
    reasons: [
      {
        id: id(600),
        branchId: null,
        kind: 'void',
        name: { vi: 'Khách đổi ý' },
        sortOrder: 0,
        returnsToStock: false,
      },
      {
        id: id(601),
        branchId: null,
        kind: 'discount',
        name: { vi: 'Khách quen' },
        sortOrder: 0,
        returnsToStock: false,
      },
    ],
    printers: [],
    receiptTemplate: null,
    kitchen: { stations: [], routes: [] },
    paymentMethods: [
      { method: 'cash', isEnabled: true },
      { method: 'bank_transfer', isEnabled: true },
      { method: 'card', isEnabled: true },
    ],
    counters: { lastSeq: 0, lastInvoiceNumber: 0 },
    cashSessionId: null,
    cashSessionCode: null,
    ...patch,
  };
}

/** The registration of the test device. */
export const DEVICE = {
  deviceId: IDS.device,
  code: 'Q1-P01',
  name: 'Quầy 1',
  kind: 'pos',
  branchId: IDS.branch,
  branchName: 'Quận 1',
  branchCode: 'Q1',
  deviceToken: 'device-token',
  registeredAt: '2026-12-01T00:00:00.000Z',
} as const;
