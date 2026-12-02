import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { apiSuccessSchema, menuSnapshotSchema, notePresetSchema } from '@fnb/contract';

import { createBranch, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';

import type { TestSession } from '../../test/auth-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { NotePreset } from '@fnb/contract';

/** M3-38 (D-55): preset item notes on Admin, carried in the POS snapshot. */

let test: TestApp;
let owner: TestSession;
let branchId: string;

const presetBody = apiSuccessSchema(notePresetSchema);
const listBody = apiSuccessSchema(notePresetSchema.array());
const snapshotBody = apiSuccessSchema(menuSnapshotSchema);

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  branchId = await createBranch(test, 'Q1');
  owner = await signInAs(test, 'owner', null);
});

async function create(vi: string, en?: string): Promise<NotePreset> {
  const response = await test.http
    .post('/note-presets')
    .set(owner.headers())
    .send({ name: en ? { vi, en } : { vi } });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return presetBody.parse(response.body).data;
}

async function snapshot() {
  const response = await test.http
    .get(`/branches/${branchId}/menu/snapshot`)
    .set(owner.headers(branchId))
    .expect(200);
  return snapshotBody.parse(response.body).data;
}

describe('note presets', () => {
  it('creates, orders, hides and deletes presets; the snapshot carries the active ones', async () => {
    const versionBefore = (await snapshot()).version;
    const spicy = await create('Ít cay', 'Less spicy');
    const onion = await create('Không hành', 'No onion');
    expect([spicy.sortOrder, onion.sortOrder]).toEqual([0, 1]);

    const reordered = await test.http
      .put('/note-presets/order')
      .set(owner.headers())
      .send({ presetIds: [onion.id, spicy.id] })
      .expect(200);
    expect(listBody.parse(reordered.body).data.map((row) => row.name.vi)).toEqual([
      'Không hành',
      'Ít cay',
    ]);

    let menu = await snapshot();
    expect(menu.version).toBeGreaterThan(versionBefore);
    expect(menu.notePresets.map((row) => row.name.vi)).toEqual(['Không hành', 'Ít cay']);

    await test.http
      .patch(`/note-presets/${onion.id}`)
      .set(owner.headers())
      .send({ isActive: false })
      .expect(200);
    menu = await snapshot();
    expect(menu.notePresets.map((row) => row.id)).toEqual([spicy.id]);

    await test.http.delete(`/note-presets/${spicy.id}`).set(owner.headers()).expect(204);
    const list = await test.http.get('/note-presets').set(owner.headers(branchId)).expect(200);
    expect(listBody.parse(list.body).data.map((row) => row.id)).toEqual([onion.id]);
    expect((await snapshot()).notePresets).toEqual([]);
  });

  it('refuses a stale order, a too long name and callers without menu.manage', async () => {
    const spicy = await create('Ít cay');
    await test.http
      .put('/note-presets/order')
      .set(owner.headers())
      .send({ presetIds: [] })
      .expect(400);
    await test.http
      .post('/note-presets')
      .set(owner.headers())
      .send({ name: { vi: 'x'.repeat(41) } })
      .expect(400);
    const manager = await signInAs(test, 'manager', branchId);
    await test.http.get('/note-presets').set(manager.headers(branchId)).expect(200);
    await test.http
      .patch(`/note-presets/${spicy.id}`)
      .set(manager.headers(branchId))
      .send({ isActive: false })
      .expect(403);
  });
});
