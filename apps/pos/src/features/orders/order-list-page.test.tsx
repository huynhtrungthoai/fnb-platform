import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { createMenuIndex } from '@fnb/pos-core';

import { db } from '../../lib/db';
import { DEVICE, IDS, makeSnapshot, makeStaff, MENU } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { getLocalOrder, saveLocalOrder } from '../payment/order-history';
import { addSelection, createDraft, draftStore } from '../sale/draft-store';
import { sessionStore } from '../session/session-store';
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
});
