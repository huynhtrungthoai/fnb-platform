import { uuidv7 } from '@fnb/utils';

import { cashAccounts, cashSessions } from '../modules/cash/schema.js';
import {
  categories,
  modifierGroups,
  modifiers,
  productModifierGroups,
  products,
  productVariants,
} from '../modules/catalog/schema.js';
import { devices } from '../modules/devices/schema.js';
import { assignRole, openSession, roleIdOf } from './auth-helpers.js';

import type { TestSession } from './auth-helpers.js';
import type { TestApp } from './test-app.js';
import type { DefaultRoleCode, OrderLine } from '@fnb/contract';

/** A small menu for sales tests. Prices in VND. */
export interface TestMenu {
  /** Hotdog, 45,000, no options. */
  hotdog: { id: string; name: { vi: string; en: string }; price: number };
  /** Coffee with sizes M (30,000, default) and L (35,000) and a required sugar group. */
  coffee: {
    id: string;
    name: { vi: string };
    variants: { m: string; l: string };
    sugarGroup: string;
    lessSugar: string;
    extraShot: { id: string; price: number };
  };
}

/** Inserts the test menu straight into the shared catalog. */
export async function seedTestMenu(test: TestApp): Promise<TestMenu> {
  const [category] = await test.db
    .insert(categories)
    .values({ name: { vi: 'Món chính', en: 'Mains' } })
    .returning({ id: categories.id });
  const categoryId = category?.id ?? '';
  const hotdogName = { vi: 'Hotdog phô mai', en: 'Cheese hotdog' };
  const [hotdog] = await test.db
    .insert(products)
    .values({ categoryId, name: hotdogName, price: 45_000 })
    .returning({ id: products.id });
  const [coffee] = await test.db
    .insert(products)
    .values({ categoryId, name: { vi: 'Cà phê sữa' } })
    .returning({ id: products.id });
  const coffeeId = coffee?.id ?? '';
  const [m, l] = await test.db
    .insert(productVariants)
    .values([
      { productId: coffeeId, name: { vi: 'M' }, price: 30_000, isDefault: true, sortOrder: 0 },
      { productId: coffeeId, name: { vi: 'L' }, price: 35_000, sortOrder: 1 },
    ])
    .returning({ id: productVariants.id });
  const [group] = await test.db
    .insert(modifierGroups)
    .values({ name: { vi: 'Đường' }, minSelect: 1, maxSelect: 2, maxRepeat: 2 })
    .returning({ id: modifierGroups.id });
  const groupId = group?.id ?? '';
  const [less, shot] = await test.db
    .insert(modifiers)
    .values([
      { groupId, name: { vi: 'Ít đường' }, priceDelta: 0, sortOrder: 0 },
      { groupId, name: { vi: 'Thêm shot' }, priceDelta: 10_000, sortOrder: 1 },
    ])
    .returning({ id: modifiers.id });
  await test.db.insert(productModifierGroups).values({ productId: coffeeId, groupId });
  return {
    hotdog: { id: hotdog?.id ?? '', name: hotdogName, price: 45_000 },
    coffee: {
      id: coffeeId,
      name: { vi: 'Cà phê sữa' },
      variants: { m: m?.id ?? '', l: l?.id ?? '' },
      sugarGroup: groupId,
      lessSugar: less?.id ?? '',
      extraShot: { id: shot?.id ?? '', price: 10_000 },
    },
  };
}

/** Registers a POS device at a branch and returns its id and code. */
export async function createDevice(
  test: TestApp,
  branchId: string,
  code: string,
  kind: 'pos' | 'handheld' | 'kds' = 'pos',
): Promise<{ id: string; code: string; secret: string }> {
  const secret = `secret-${code}`;
  const [row] = await test.db
    .insert(devices)
    .values({ branchId, code, name: code, kind, tokenHash: uuidv7(), secretKey: secret })
    .returning({ id: devices.id });
  return { id: row?.id ?? '', code, secret };
}

/** A staff member of a default group at a branch, signed in on a device. */
export async function signInOnDevice(
  test: TestApp,
  roleCode: DefaultRoleCode,
  branchId: string,
  deviceId: string,
): Promise<TestSession> {
  const userId = uuidv7();
  await assignRole(test, { userId, branchId, roleId: await roleIdOf(test, roleCode) });
  return openSession(test, userId, { deviceId });
}

/** A hotdog line as a POS would send it. */
export function hotdogLine(menu: TestMenu, quantity = 1, id = uuidv7()): OrderLine {
  return {
    id,
    productId: menu.hotdog.id,
    variantId: null,
    name: menu.hotdog.name,
    variantName: null,
    unitPrice: menu.hotdog.price,
    modifiers: [],
    quantity,
    note: null,
    taxRatePercent: null,
    discount: null,
    status: 'pending',
  };
}

/** A large coffee with an extra shot (35,000 + 10,000). */
export function coffeeLine(menu: TestMenu, quantity = 1, id = uuidv7()): OrderLine {
  return {
    id,
    productId: menu.coffee.id,
    variantId: menu.coffee.variants.l,
    name: menu.coffee.name,
    variantName: { vi: 'L' },
    unitPrice: 35_000,
    modifiers: [
      {
        modifierId: menu.coffee.extraShot.id,
        groupId: menu.coffee.sugarGroup,
        name: { vi: 'Thêm shot' },
        priceDelta: menu.coffee.extraShot.price,
        quantity: 1,
      },
    ],
    quantity,
    note: null,
    taxRatePercent: null,
    discount: null,
    status: 'pending',
  };
}

/** Next invoice number of a device in tests. */
export function invoiceNumber(deviceCode: string, number: number): string {
  return `${deviceCode}-${String(number).padStart(6, '0')}`;
}

/** Opens a cashier session on a device straight in the database (the API comes with M3-12). */
export async function openCashSession(
  test: TestApp,
  input: { branchId: string; deviceId: string; userId: string; openingFloat?: number },
): Promise<{ sessionId: string; accountId: string }> {
  const [account] = await test.db
    .insert(cashAccounts)
    .values({ branchId: input.branchId, kind: 'drawer', name: 'Két', deviceId: input.deviceId })
    .onConflictDoNothing()
    .returning({ id: cashAccounts.id });
  const [session] = await test.db
    .insert(cashSessions)
    .values({
      code: `CA-TEST-${uuidv7()}`,
      branchId: input.branchId,
      deviceId: input.deviceId,
      cashAccountId: account?.id ?? '',
      status: 'open',
      businessDate: '2026-12-02',
      openedBy: input.userId,
      openedAt: new Date(),
      openingFloat: input.openingFloat ?? 0,
    })
    .returning({ id: cashSessions.id });
  return { sessionId: session?.id ?? '', accountId: account?.id ?? '' };
}
