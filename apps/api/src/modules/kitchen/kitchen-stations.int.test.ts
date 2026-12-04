import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  apiSuccessSchema,
  kitchenRoutingSchema,
  kitchenStationSchema,
  syncSnapshotSchema,
} from '@fnb/contract';
import { createKitchenRouter } from '@fnb/pos-core';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createDevice, seedTestMenu, signInOnDevice } from '../../test/pos-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { products } from '../catalog/schema.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestMenu } from '../../test/pos-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { KitchenStation } from '@fnb/contract';

/** M4-07: stations and routing of a branch (KDS-01 → 03), carried in the POS snapshot. */

let test: TestApp;
let branchId: string;
let manager: TestSession;
let menu: TestMenu;
let categoryId: string;

const stationBody = apiSuccessSchema(kitchenStationSchema);
const routingBody = apiSuccessSchema(kitchenRoutingSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  manager = await signInAs(test, 'manager', branchId);
  menu = await seedTestMenu(test);
  const [row] = await test.db.select({ categoryId: products.categoryId }).from(products);
  categoryId = row?.categoryId ?? '';
});

async function addStation(body: Record<string, unknown>): Promise<KitchenStation> {
  const response = await test.http
    .post('/kitchen/stations')
    .set(manager.headers(branchId))
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return stationBody.parse(response.body).data;
}

describe('kitchen stations and routing', () => {
  it('adds stations in order, edits them and keeps the thresholds in order', async () => {
    const hot = await addStation({ name: { vi: 'Bếp nóng', en: 'Hot kitchen' } });
    const bar = await addStation({ name: { vi: 'Bar' }, receiveMode: 'printer', warnMinutes: 5 });
    expect([hot.sortOrder, bar.sortOrder]).toEqual([0, 1]);
    expect(hot).toMatchObject({ receiveMode: 'both', warnMinutes: 8, overdueMinutes: 12 });

    await test.http
      .post('/kitchen/stations')
      .set(manager.headers(branchId))
      .send({ name: { vi: 'Sai' }, warnMinutes: 20, overdueMinutes: 10 })
      .expect(400);
    const tooEarly = await test.http
      .patch(`/kitchen/stations/${bar.id}`)
      .set(manager.headers(branchId))
      .send({ overdueMinutes: 3 });
    expect(tooEarly.status).toBe(400);

    const edited = await test.http
      .patch(`/kitchen/stations/${bar.id}`)
      .set(manager.headers(branchId))
      .send({ receiveMode: 'screen', overdueMinutes: 9 })
      .expect(200);
    expect(stationBody.parse(edited.body).data).toMatchObject({
      receiveMode: 'screen',
      overdueMinutes: 9,
    });
  });

  it('replaces the routes, refuses unknown targets and drops a removed station’s routes', async () => {
    const hot = await addStation({ name: { vi: 'Bếp nóng' } });
    const bar = await addStation({ name: { vi: 'Bar' } });
    const saved = await test.http
      .put('/kitchen/routes')
      .set(manager.headers(branchId))
      .send({
        routes: [
          { stationId: hot.id, categoryId, productId: null },
          { stationId: bar.id, categoryId: null, productId: menu.coffee.id },
        ],
      })
      .expect(200);
    const routing = routingBody.parse(saved.body).data;
    const router = createKitchenRouter(routing, {
      categoryOf: () => categoryId,
      parentOf: () => null,
    });
    expect(router.stationOf(menu.hotdog.id)).toBe(hot.id);
    expect(router.stationOf(menu.coffee.id)).toBe(bar.id);

    await test.http
      .put('/kitchen/routes')
      .set(manager.headers(branchId))
      .send({
        routes: [
          { stationId: hot.id, categoryId, productId: null },
          { stationId: bar.id, categoryId, productId: null },
        ],
      })
      .expect(400);
    await test.http
      .put('/kitchen/routes')
      .set(manager.headers(branchId))
      .send({ routes: [{ stationId: hot.id, categoryId: hot.id, productId: null }] })
      .expect(404);

    await test.http
      .delete(`/kitchen/stations/${bar.id}`)
      .set(manager.headers(branchId))
      .expect(204);
    const after = routingBody.parse(
      (await test.http.get('/kitchen/routing').set(manager.headers(branchId)).expect(200)).body,
    ).data;
    expect(after.stations.map((row) => row.id)).toEqual([hot.id]);
    expect(after.routes).toEqual([{ stationId: hot.id, categoryId, productId: null }]);
  });

  it('keeps branches apart and needs the permissions', async () => {
    const hot = await addStation({ name: { vi: 'Bếp nóng' } });
    const other = await createBranch(test, 'Q3');
    const otherManager = await signInAs(test, 'manager', other);
    await test.http
      .patch(`/kitchen/stations/${hot.id}`)
      .set(otherManager.headers(other))
      .send({ isActive: false })
      .expect(404);
    await test.http
      .put('/kitchen/routes')
      .set(otherManager.headers(other))
      .send({ routes: [{ stationId: hot.id, categoryId, productId: null }] })
      .expect(404);
    await test.http.get('/kitchen/routing').set(otherManager.headers(branchId)).expect(403);

    const cook = await signInAs(test, 'kitchen', branchId);
    await test.http.get('/kitchen/routing').set(cook.headers(branchId)).expect(200);
    await test.http
      .post('/kitchen/stations')
      .set(cook.headers(branchId))
      .send({ name: { vi: 'Bar' } })
      .expect(403);
  });

  it('gives the POS the active stations and their routes in the snapshot', async () => {
    const hot = await addStation({ name: { vi: 'Bếp nóng' } });
    const off = await addStation({ name: { vi: 'Bếp nguội' } });
    await test.http
      .put('/kitchen/routes')
      .set(manager.headers(branchId))
      .send({
        routes: [
          { stationId: hot.id, categoryId, productId: null },
          { stationId: off.id, categoryId: null, productId: menu.coffee.id },
        ],
      })
      .expect(200);
    await test.http
      .patch(`/kitchen/stations/${off.id}`)
      .set(manager.headers(branchId))
      .send({ isActive: false })
      .expect(200);
    const device = await createDevice(test, branchId, 'Q1-P01');
    const cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
    const response = await test.http
      .get('/sync/snapshot')
      .set(cashier.headers(branchId))
      .expect(200);
    const snapshot = apiSuccessSchema(syncSnapshotSchema).parse(response.body).data;
    expect(snapshot.kitchen.stations.map((row) => row.id)).toEqual([hot.id]);
    expect(snapshot.kitchen.routes).toEqual([{ stationId: hot.id, categoryId, productId: null }]);
  });
});
