import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { createMenuIndex } from '@fnb/pos-core';

import { db } from '../../lib/db';
import { DEVICE, IDS, makeSnapshot, makeStaff, MENU } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { getLocalOrder, listLocalOrders, saveLocalOrder } from '../payment/order-history';
import { addSelection, createDraft, draftStore } from '../sale/draft-store';
import { sessionStore } from '../session/session-store';
import { shiftStore } from '../shift/shift-store';
import { snapshotStore } from '../sync/snapshot-store';
import { OrderListPage } from './order-list-page';

import type { LocalOrder } from '../payment/order-history';

const staff = makeStaff();

function paidOrder(invoiceNumber: string, queueNumber: number): LocalOrder {
  draftStore.set(createDraft('dine_in'));
  addSelection(createMenuIndex(MENU), {
    productId: IDS.tea,
    variantId: null,
    modifiers: [],
    quantity: 1,
    note: null,
  });
  return {
    ...draftStore.get(),
    invoiceNumber,
    payments: [
      {
        id: `${invoiceNumber}-pay`,
        method: 'cash',
        amount: 29_000,
        tendered: 50_000,
        change: 21_000,
        roundingAmount: 0,
        tipAmount: 0,
        reference: null,
        at: '2026-12-02T04:00:00.000Z',
        cashSessionId: null,
      },
    ],
    refunds: [],
    total: 29_000,
    queueNumber,
    queuePrefix: null,
    cashierName: staff.fullName,
    cashSessionId: null,
    businessDate: '2026-12-02',
    paidAt: `2026-12-02T04:0${String(queueNumber)}:00.000Z`,
    reprintCount: 0,
  };
}

beforeEach(async () => {
  await db.orders.clear();
  deviceStore.set(DEVICE);
  sessionStore.set({
    userId: staff.userId,
    fullName: staff.fullName,
    roleName: staff.roleName,
    permissions: staff.permissions,
    limits: staff.limits,
    isOffline: false,
    unlockedAt: '2026-12-02T03:00:00.000Z',
  });
  snapshotStore.set(makeSnapshot());
  shiftStore.set(null);
  await saveLocalOrder(paidOrder('Q1-P01-000001', 1));
  await saveLocalOrder(paidOrder('Q1-P01-000002', 2));
});

describe('OrderListPage (POS-40, 41)', () => {
  it('lists the orders of the device, filters them and reprints one marked as a copy', async () => {
    await renderPage(OrderListPage, { path: '/orders', permissions: ['order.view'] });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000002/);
    expect(screen.getAllByRole('button', { name: 'Xem' })).toHaveLength(2);
    await user.type(screen.getByLabelText('Tìm số hoá đơn, số thứ tự, SĐT'), '000001');
    expect(screen.getAllByRole('button', { name: 'Xem' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Xem' }));
    const dialog = await screen.findByRole('dialog', { name: 'Đơn Q1-P01-000001' });
    await user.click(within(dialog).getByRole('button', { name: 'In lại hoá đơn' }));
    const preview = await screen.findByLabelText(/Xem trước bill/);
    expect(preview.textContent).toMatch(/BẢN IN LẠI \(lần 1\)/);
    await waitFor(async () => {
      const ids = (await db.orders.toArray()).map((row) => row.id);
      const stored = await getLocalOrder(ids[0] ?? '');
      expect(stored).not.toBeNull();
    });
  });

  it('asks a manager to approve a reprint when the cashier lacks order.reprint', async () => {
    sessionStore.set({
      userId: staff.userId,
      fullName: staff.fullName,
      roleName: staff.roleName,
      permissions: staff.permissions.filter((code) => code !== 'order.reprint'),
      limits: staff.limits,
      isOffline: false,
      unlockedAt: '2026-12-02T03:00:00.000Z',
    });
    await renderPage(OrderListPage, { path: '/orders', permissions: ['order.view'] });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000002/);
    await user.click(screen.getAllByRole('button', { name: 'Xem' })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: /Đơn Q1-P01-00000/ });
    await user.click(within(dialog).getByRole('button', { name: 'In lại hoá đơn' }));
    expect(await screen.findByText(/In lại bill/)).toBeTruthy();
    expect(screen.queryByLabelText(/Xem trước bill/)).toBeNull();
  });

  it('refunds a whole order from the open shift after a danger confirmation (M3-39)', async () => {
    sessionStore.set({
      userId: staff.userId,
      fullName: staff.fullName,
      roleName: staff.roleName,
      permissions: [...staff.permissions, 'order.refund'],
      limits: staff.limits,
      isOffline: true,
      unlockedAt: '2026-12-02T03:00:00.000Z',
    });
    shiftStore.set({
      id: '00000000-0000-7000-8000-000000000777',
      code: 'CA-Q1-0005',
      status: 'open',
      openedAt: '2026-12-02T02:00:00.000Z',
      openedBy: staff.userId,
      openedByName: staff.fullName,
      openingFloat: 0,
      movements: [],
      closedAt: null,
      countedAmount: null,
      note: null,
    });
    await renderPage(OrderListPage, { path: '/orders', permissions: ['order.view'] });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000002/);
    await user.type(screen.getByLabelText('Tìm số hoá đơn, số thứ tự, SĐT'), '000001');
    await user.click(screen.getByRole('button', { name: 'Xem' }));
    const detail = await screen.findByRole('dialog', { name: 'Đơn Q1-P01-000001' });
    await user.click(within(detail).getByRole('button', { name: 'Hoàn tiền' }));
    const refund = await screen.findByRole('dialog', { name: 'Hoàn tiền đơn Q1-P01-000001' });
    // The amount comes from pos-core: the whole order gives back all that was paid.
    expect(within(refund).getByText(/29\.000/)).toBeTruthy();
    await user.click(within(refund).getByRole('button', { name: 'Tiếp tục' }));
    const confirm = await screen.findByRole('dialog', { name: 'Hoàn tiền cho khách?' });
    await user.type(within(confirm).getByRole('textbox'), 'Khách đổi ý');
    await user.click(within(confirm).getByRole('button', { name: 'Hoàn tiền' }));
    await waitFor(async () => {
      const command = (await db.outbox.toArray()).find((entry) => entry.type === 'order.refund');
      expect(command?.payload).toMatchObject({
        items: null,
        reason: 'Khách đổi ý',
        cashSessionId: '00000000-0000-7000-8000-000000000777',
      });
    });
    await waitFor(async () => {
      const stored = (await listLocalOrders()).find((row) => row.invoiceNumber === 'Q1-P01-000001');
      expect(stored?.refunds[0]).toMatchObject({ amount: 29_000, isFull: true });
      // Offline: the refund keeps the device's provisional code until the server answers.
      expect(stored?.refunds[0]?.code).toMatch(/^HT-Q1-P01-\d{4}$/);
    });
  });

  it('needs an open shift to refund', async () => {
    await renderPage(OrderListPage, { path: '/orders', permissions: ['order.view'] });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000002/);
    await user.click(screen.getAllByRole('button', { name: 'Xem' })[0] ?? document.body);
    const detail = await screen.findByRole('dialog', { name: /Đơn Q1-P01-00000/ });
    await user.click(within(detail).getByRole('button', { name: 'Hoàn tiền' }));
    expect(await screen.findByText(/Cần mở ca trước khi hoàn tiền/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toHaveProperty('disabled', true);
  });
});
