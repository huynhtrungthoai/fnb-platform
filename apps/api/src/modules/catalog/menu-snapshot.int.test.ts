import { io } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { menuSnapshotSchema, menuVersionSchema, REALTIME_PATH } from '@fnb/contract';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { MenuSnapshotService } from './menu-snapshot.service.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { MenuSnapshot } from '@fnb/contract';
import type { AddressInfo } from 'node:net';
import type { Socket } from 'socket.io-client';

let test: TestApp;
let url: string;
let owner: TestSession;
let q1: string;
let q3: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  test = await createTestApp();
  await test.app.listen(0);
  url = `http://127.0.0.1:${(test.app.getHttpServer().address() as AddressInfo).port}`;
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  q1 = await createBranch(test, 'Q1');
  q3 = await createBranch(test, 'Q3');
  owner = await signInAs(test, 'owner', null);
});

afterEach(() => {
  for (const socket of sockets.splice(0)) {
    socket.disconnect();
  }
});

const dataOf = (body: unknown): unknown => (body as { data: unknown }).data;

async function send(method: 'post' | 'patch' | 'put', path: string, body: object, branch?: string) {
  const response = await test.http[method](path)
    .set(owner.headers(branch))
    .send(body)
    .expect((res) => {
      if (res.status >= 300) {
        throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(res.body)}`);
      }
    });
  return dataOf(response.body) as { id: string; variants?: { id: string }[] };
}

async function version(branchId: string): Promise<number> {
  const response = await test.http
    .get(`/branches/${branchId}/menu/version`)
    .set(owner.headers(branchId))
    .expect(200);
  return menuVersionSchema.parse(dataOf(response.body)).version;
}

async function snapshot(branchId: string): Promise<MenuSnapshot> {
  const response = await test.http
    .get(`/branches/${branchId}/menu/snapshot`)
    .set(owner.headers(branchId))
    .expect(200);
  return menuSnapshotSchema.parse(dataOf(response.body));
}

/** A small menu: visible and hidden categories, variants, options, an open-price product. */
async function buildMenu() {
  const food = await send('post', '/categories', { name: { vi: 'Món ăn' } });
  const drinks = await send('post', '/categories', { name: { vi: 'Đồ uống' } });
  const tea = await send('post', '/categories', { name: { vi: 'Trà' }, parentId: drinks.id });
  const hidden = await send('post', '/categories', { name: { vi: 'Ẩn' }, showOnPos: false });
  const sauces = await send('post', '/modifier-groups', {
    name: { vi: 'Chọn sốt' },
    minSelect: 1,
    modifiers: [
      { name: { vi: 'Sốt cay' }, isDefault: true },
      { name: { vi: 'Sốt BBQ' }, priceDelta: 5000 },
    ],
  });
  const hotdog = await send('post', '/products', {
    categoryId: food.id,
    name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
    price: 35_000,
  });
  await send('put', `/products/${hotdog.id}/modifier-groups`, { groupIds: [sauces.id] });
  const peachTea = await send('post', '/products', {
    categoryId: tea.id,
    name: { vi: 'Trà đào' },
    variants: [
      { name: { vi: 'M' }, price: 30_000 },
      { name: { vi: 'L' }, price: 38_000 },
    ],
  });
  const seafood = await send('post', '/products', {
    categoryId: food.id,
    name: { vi: 'Hải sản' },
    kind: 'open_price',
  });
  const secret = await send('post', '/products', {
    categoryId: hidden.id,
    name: { vi: 'Món ẩn' },
    price: 1,
  });
  const stopped = await send('post', '/products', {
    categoryId: food.id,
    name: { vi: 'Ngừng' },
    price: 1,
  });
  await test.http.post(`/products/${stopped.id}/deactivate`).set(owner.headers()).expect(200);
  return { sauces, hotdog, peachTea, seafood, secret };
}

describe('menu version (MENU-40)', () => {
  it('moves for every branch on shared changes and for one branch on branch changes', async () => {
    expect(await version(q1)).toBe(0);
    const menu = await buildMenu();
    const q1After = await version(q1);
    const q3After = await version(q3);
    expect(q1After).toBeGreaterThan(0);
    expect(q3After).toBe(q1After);

    await send(
      'patch',
      `/branches/${q1}/menu`,
      { products: [{ productId: menu.hotdog.id, price: 39_000 }] },
      q1,
    );
    expect(await version(q1)).toBeGreaterThan(q1After);
    expect(await version(q3)).toBe(q3After);
  });

  it('pushes catalog.changed to the branch room and to everyone for shared changes', async () => {
    const menu = await buildMenu();
    const socket = io(url, {
      path: REALTIME_PATH,
      transports: ['websocket'],
      auth: { token: owner.token, branchId: q3 },
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((resolve) => {
      socket.once('connect', () => {
        resolve();
      });
    });
    const events: unknown[] = [];
    socket.on('catalog.changed', (payload: unknown) => {
      events.push(payload);
    });

    await send(
      'patch',
      `/branches/${q1}/menu`,
      { products: [{ productId: menu.hotdog.id, price: 1 }] },
      q1,
    );
    await send(
      'patch',
      `/branches/${q3}/menu`,
      { products: [{ productId: menu.hotdog.id, price: 2 }] },
      q3,
    );
    await send('patch', `/products/${menu.hotdog.id}`, { name: { vi: 'Hotdog' } });
    await expect.poll(() => events).toEqual([{ branchId: q3 }, { branchId: null }]);
  });
});

describe('menu snapshot (MENU-40)', () => {
  it('holds what POS sells at the branch, with branch prices applied', async () => {
    const menu = await buildMenu();
    const [, large] = menu.peachTea.variants ?? [];
    await send(
      'patch',
      `/branches/${q1}/menu`,
      {
        products: [
          { productId: menu.hotdog.id, price: 39_000 },
          { productId: menu.seafood.id, isEnabled: false },
        ],
        variants: [{ variantId: large?.id, price: 40_000 }],
      },
      q1,
    );

    const q1Menu = await snapshot(q1);
    expect(q1Menu.version).toBe(await version(q1));
    expect(q1Menu.categories.map((row) => row.name.vi)).toEqual(['Món ăn', 'Đồ uống', 'Trà']);
    const byName = new Map(q1Menu.products.map((row) => [row.name.vi, row]));
    expect([...byName.keys()].sort()).toEqual(['Hotdog phô mai', 'Trà đào']);
    expect(byName.get('Hotdog phô mai')).toMatchObject({
      price: 39_000,
      nameSearch: 'hotdog pho mai cheese hotdog',
      modifierGroupIds: [menu.sauces.id],
      soldOut: null,
    });
    expect(byName.get('Trà đào')?.variants.map((row) => row.price)).toEqual([30_000, 40_000]);
    expect(q1Menu.modifierGroups).toHaveLength(1);
    expect(q1Menu.modifierGroups[0]?.modifiers.map((row) => row.priceDelta)).toEqual([0, 5000]);

    const q3Menu = await snapshot(q3);
    expect(q3Menu.products.find((row) => row.name.vi === 'Hotdog phô mai')?.price).toBe(35_000);
    expect(q3Menu.products.some((row) => row.name.vi === 'Hải sản')).toBe(true);
  });

  it('carries sold-out marks still in force, with their end', async () => {
    const menu = await buildMenu();
    const evening = new Date('2026-12-01T14:30:00.000Z');
    await send('post', `/branches/${q1}/menu/sold-out`, { productIds: [menu.hotdog.id] }, q1);

    const service = test.app.get(MenuSnapshotService);
    const now = await service.snapshot(q1);
    expect(now.products.find((row) => row.id === menu.hotdog.id)?.soldOut).toMatchObject({
      since: expect.any(String) as unknown,
    });
    const muchLater = await service.snapshot(q1, new Date(evening.getTime() + 365 * 86_400_000));
    expect(muchLater.products.find((row) => row.id === menu.hotdog.id)?.soldOut).toBeNull();
  });

  it('is readable by the branch staff only', async () => {
    const cashier = await signInAs(test, 'cashier', q1);
    await test.http.get(`/branches/${q1}/menu/snapshot`).set(cashier.headers(q1)).expect(200);
    await test.http.get(`/branches/${q3}/menu/snapshot`).set(cashier.headers(q1)).expect(403);
  });
});
