import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_RECEIPT_TEMPLATE_SETTINGS,
  apiSuccessSchema,
  branchPaymentMethodSchema,
  printTemplateSchema,
  orderReasonSchema,
  printerSchema,
  syncSnapshotSchema,
} from '@fnb/contract';

import { createBranch, signInAs } from './test/auth-helpers.js';
import { createDevice, signInOnDevice } from './test/pos-helpers.js';
import { createTestApp } from './test/test-app.js';

import type { TestSession } from './test/auth-helpers.js';
import type { TestApp } from './test/test-app.js';

/**
 * M3-29, M3-32: reasons, payment methods, printers and the receipt template set up on Admin
 * reach the POS snapshot.
 */

let test: TestApp;
let branchId: string;
let owner: TestSession;
let manager: TestSession;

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
  manager = await signInAs(test, 'manager', branchId);
});

let devices = 0;

async function snapshot() {
  devices += 1;
  const device = await createDevice(test, branchId, `Q1-P${String(devices).padStart(2, '0')}`);
  const cashier = await signInOnDevice(test, 'cashier', branchId, device.id);
  const response = await test.http.get('/sync/snapshot').set(cashier.headers(branchId));
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return apiSuccessSchema(syncSnapshotSchema).parse(response.body).data;
}

describe('order reasons (POS-24)', () => {
  it('adds a shared and a branch reason, edits and deletes; shared ones need all branches', async () => {
    const shared = await test.http
      .post('/order-reasons')
      .set(owner.headers(branchId))
      .send({ kind: 'void', name: { vi: 'Khách đổi món', en: 'Changed order' } })
      .expect(201);
    const local = await test.http
      .post('/order-reasons')
      .set(owner.headers(branchId))
      .send({ kind: 'void', name: { vi: 'Hết bánh' }, branchId })
      .expect(201);
    const localId = apiSuccessSchema(orderReasonSchema).parse(local.body).data.id;
    await test.http
      .patch(`/order-reasons/${localId}`)
      .set(owner.headers(branchId))
      .send({ name: { vi: 'Hết bánh mì' } })
      .expect(200);
    // M3-40: a branch manager may not touch the shared reasons.
    await test.http
      .post('/order-reasons')
      .set(manager.headers(branchId))
      .send({ kind: 'void', name: { vi: 'Thử' } })
      .expect(403);
    await test.http
      .delete(`/order-reasons/${apiSuccessSchema(orderReasonSchema).parse(shared.body).data.id}`)
      .set(manager.headers(branchId))
      .expect(403);

    let reasons = (await snapshot()).reasons.filter((reason) => reason.kind === 'void');
    expect(reasons.map((reason) => reason.name.vi)).toEqual(
      expect.arrayContaining(['Khách đổi món', 'Hết bánh mì']),
    );
    await test.http
      .delete(`/order-reasons/${apiSuccessSchema(orderReasonSchema).parse(shared.body).data.id}`)
      .set(owner.headers(branchId))
      .expect(204);
    const list = await test.http
      .get('/order-reasons?kind=void')
      .set(manager.headers(branchId))
      .expect(200);
    reasons = apiSuccessSchema(orderReasonSchema.array()).parse(list.body).data;
    expect(reasons.map((reason) => reason.name.vi)).toEqual(['Hết bánh mì']);
  });
});

describe('branch reasons (M3-40)', () => {
  it('lets a branch manager keep the reasons of their branch, and only theirs', async () => {
    const other = await createBranch(test, 'Q9');
    const created = await test.http
      .post('/order-reasons')
      .set(manager.headers(branchId))
      .send({ kind: 'refund', name: { vi: 'Món nguội' }, branchId })
      .expect(201);
    const id = apiSuccessSchema(orderReasonSchema).parse(created.body).data.id;
    await test.http
      .patch(`/order-reasons/${id}`)
      .set(manager.headers(branchId))
      .send({ name: { vi: 'Món bị nguội' } })
      .expect(200);
    await test.http
      .post('/order-reasons')
      .set(manager.headers(branchId))
      .send({ kind: 'refund', name: { vi: 'Khác' }, branchId: other })
      .expect(403);
    const theirs = await test.http
      .post('/order-reasons')
      .set(owner.headers(other))
      .send({ kind: 'refund', name: { vi: 'Của Q9' }, branchId: other })
      .expect(201);
    await test.http
      .delete(`/order-reasons/${apiSuccessSchema(orderReasonSchema).parse(theirs.body).data.id}`)
      .set(manager.headers(branchId))
      .expect(403);
    const shared = await test.http
      .post('/order-reasons')
      .set(owner.headers(branchId))
      .send({ kind: 'refund', name: { vi: 'Khách đổi ý' } })
      .expect(201);
    expect(apiSuccessSchema(orderReasonSchema).parse(shared.body).data.branchId).toBeNull();

    // The POS of the branch gets the shared reasons and its own, not another branch's.
    const names = (await snapshot()).reasons
      .filter((reason) => reason.kind === 'refund')
      .map((reason) => reason.name.vi);
    expect(names).toEqual(expect.arrayContaining(['Món bị nguội', 'Khách đổi ý']));
    expect(names).not.toContain('Của Q9');

    await test.http.delete(`/order-reasons/${id}`).set(manager.headers(branchId)).expect(204);
  });
});

describe('payment methods (PAY-01, 02)', () => {
  it('turns a method off for the branch and the POS sees it', async () => {
    const before = await test.http.get('/payment-methods').set(owner.headers(branchId)).expect(200);
    expect(
      apiSuccessSchema(branchPaymentMethodSchema.array()).parse(before.body).data,
    ).toHaveLength(6);
    await test.http
      .put('/payment-methods/card')
      .set(owner.headers(branchId))
      .send({ isEnabled: false })
      .expect(200);
    await test.http
      .put('/payment-methods/cash')
      .set(owner.headers(branchId))
      .send({ isEnabled: true, cashAccountId: '0190a000-0000-7000-8000-000000000001' })
      .expect(400);
    await test.http
      .put('/payment-methods/card')
      .set(manager.headers(branchId))
      .send({ isEnabled: true })
      .expect(403);
    const methods = (await snapshot()).paymentMethods;
    expect(methods.find((item) => item.method === 'card')?.isEnabled).toBe(false);
  });
});

describe('branch printers (PRINT-12)', () => {
  it('declares, edits and removes printers; the POS gets the active ones', async () => {
    const lan = await test.http
      .post('/printers')
      .set(manager.headers(branchId))
      .send({ name: 'Máy quầy', paper: 'k80', connection: 'lan', address: '192.168.1.50' })
      .expect(201);
    const lanId = apiSuccessSchema(printerSchema).parse(lan.body).data.id;
    await test.http
      .post('/printers')
      .set(manager.headers(branchId))
      .send({ name: 'Thiếu địa chỉ', paper: 'k80', connection: 'lan' })
      .expect(400);
    const bt = await test.http
      .post('/printers')
      .set(manager.headers(branchId))
      .send({ name: 'Máy bar', paper: 'k57', connection: 'bluetooth', hasDrawer: false })
      .expect(201);
    await test.http
      .patch(`/printers/${apiSuccessSchema(printerSchema).parse(bt.body).data.id}`)
      .set(manager.headers(branchId))
      .send({ isActive: false })
      .expect(200);
    let printers = (await snapshot()).printers;
    expect(printers.map((printer) => printer.name)).toEqual(['Máy quầy']);

    await test.http.delete(`/printers/${lanId}`).set(manager.headers(branchId)).expect(204);
    const cashier = await signInAs(test, 'cashier', branchId);
    await test.http.get('/printers').set(cashier.headers(branchId)).expect(403);
    printers = (await snapshot()).printers;
    expect(printers).toEqual([]);
  });
});

describe('receipt template (PRINT-21 → 23, M3-32)', () => {
  it('starts from the default, saves a branch template and hands it to the POS', async () => {
    const first = await test.http
      .get('/print-templates/receipt')
      .set(manager.headers(branchId))
      .expect(200);
    expect(apiSuccessSchema(printTemplateSchema).parse(first.body).data).toMatchObject({
      template: DEFAULT_RECEIPT_TEMPLATE_SETTINGS,
      updatedAt: null,
    });
    expect((await snapshot()).receiptTemplate).toBeNull();

    const template = {
      ...DEFAULT_RECEIPT_TEMPLATE_SETTINGS,
      wifi: 'QuanNgon · 12345678',
      greeting: { vi: 'Hẹn gặp lại', en: 'See you' },
      fontSize: 'large',
      copies: 2,
    };
    const saved = await test.http
      .put('/print-templates/receipt')
      .set(manager.headers(branchId))
      .send(template)
      .expect(200);
    expect(apiSuccessSchema(printTemplateSchema).parse(saved.body).data.updatedAt).not.toBeNull();
    expect((await snapshot()).receiptTemplate).toEqual(template);

    await test.http
      .put('/print-templates/receipt')
      .set(manager.headers(branchId))
      .send({ ...template, copies: 9 })
      .expect(400);
    const cashier = await signInAs(test, 'cashier', branchId);
    await test.http.get('/print-templates/receipt').set(cashier.headers(branchId)).expect(403);
  });
});
