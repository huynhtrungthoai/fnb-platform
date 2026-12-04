import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { createMenuIndex } from '@fnb/pos-core';

import { db } from '../../lib/db';
import { networkStore } from '../../lib/network';
import { DEVICE, IDS, makeSnapshot, makeStaff, MENU } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { getLocalOrder, listLocalOrders, saveLocalOrder } from '../payment/order-history';
import { addSelection, createDraft, draftStore } from '../sale/draft-store';
import { sessionStore } from '../session/session-store';
import { loadShiftSummary } from '../shift/shift-actions';
import { shiftStore } from '../shift/shift-store';
import { snapshotStore } from '../sync/snapshot-store';
import { listBranchRefunds } from './branch-refunds';
import { OrderListPage } from './order-list-page';

import type { FakeRequest } from '../../test/fake-api';
import type { LocalOrder } from '../payment/order-history';
import type { LocalShift } from '../shift/shift-store';
import type { Order, Refund } from '@fnb/contract';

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
    kitchenTickets: [],
    kitchenReprintCount: 0,
  };
}

/** An order paid on another device of the branch (M3-42): two hotdogs, one refunded. */
const OTHER: Order = {
  id: '01930000-0000-7000-8000-0000000000a1',
  branchId: '01930000-0000-7000-8000-0000000000b1',
  deviceId: '01930000-0000-7000-8000-0000000000d2',
  cashSessionId: '01930000-0000-7000-8000-0000000000c2',
  invoiceNumber: 'Q1-P02-000041',
  queueNumber: 41,
  queuePrefix: null,
  orderType: 'takeaway',
  status: 'sent',
  paymentStatus: 'partially_refunded',
  businessDate: '2026-12-02',
  occurredAt: '2026-12-02T04:10:00.000Z',
  catalogVersion: 1,
  calcVersion: 1,
  customerName: null,
  customerPhone: null,
  deliveryAddress: null,
  guestCount: null,
  note: null,
  orderDiscount: null,
  orderDiscountReason: null,
  itemsGross: 90_000,
  itemDiscount: 0,
  subtotal: 90_000,
  promotionDiscount: 0,
  orderDiscountAmount: 0,
  serviceCharge: 0,
  surchargeTotal: 0,
  taxTotal: 0,
  taxes: [],
  total: 90_000,
  computedTotal: 90_000,
  paidAmount: 90_000,
  refundedAmount: 45_000,
  tipAmount: 0,
  roundingAmount: 0,
  isOffline: false,
  flags: [],
  lines: [
    {
      id: '01930000-0000-7000-8000-0000000000e1',
      productId: '01930000-0000-7000-8000-0000000000f1',
      variantId: null,
      name: { vi: 'Hotdog phô mai' },
      variantName: null,
      unitPrice: 45_000,
      modifiers: [],
      quantity: 2,
      note: null,
      taxRatePercent: null,
      discount: null,
      status: 'sent',
      discountReason: null,
      sortOrder: 0,
      gross: 90_000,
      itemDiscount: 0,
      lineTotal: 90_000,
      refundedQuantity: 1,
      refundedAmount: 45_000,
      voidReason: null,
    },
  ],
  surcharges: [],
  createdBy: null,
  createdAt: '2026-12-02T04:10:00.000Z',
  updatedAt: '2026-12-02T04:10:00.000Z',
  paidAt: '2026-12-02T04:12:00.000Z',
  voidedAt: null,
  voidReason: null,
};

/** The server as the branch list and the order detail read it. */
function branchApi(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/orders') {
    const { lines: _lines, surcharges: _surcharges, taxes: _taxes, ...summary } = OTHER;
    return {
      status: 200,
      body: {
        data: [{ ...summary, createdByName: 'Trần Minh', deviceCode: 'Q1-P02' }],
        meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
      },
    };
  }
  if (path === `/orders/${OTHER.id}`) {
    return { status: 200, body: { data: OTHER } };
  }
  if (path === `/orders/${OTHER.id}/refunds`) {
    return { status: 200, body: { data: [] } };
  }
  return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Not found' } } };
}

const OPEN_SHIFT: LocalShift = {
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
};

beforeEach(async () => {
  await db.orders.clear();
  await db.kv.delete('branch-refunds');
  networkStore.set('online');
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
    // Left to refund and the amount: both all that was paid.
    expect(within(refund).getAllByText(/29\.000/)).toHaveLength(2);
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

  it('refunds an order of another device online, from the shift of this device (M3-42)', async () => {
    sessionStore.set({
      userId: staff.userId,
      fullName: staff.fullName,
      roleName: staff.roleName,
      permissions: [...staff.permissions, 'order.refund'],
      limits: staff.limits,
      isOffline: false,
      unlockedAt: '2026-12-02T03:00:00.000Z',
    });
    shiftStore.set(OPEN_SHIFT);
    await renderPage(OrderListPage, {
      path: '/orders',
      permissions: ['order.view'],
      api: branchApi,
    });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000002/);
    await user.click(screen.getByRole('radio', { name: 'Cả chi nhánh' }));
    await screen.findByText(/Q1-P02-000041/);
    await user.click(screen.getByRole('button', { name: 'Xem' }));
    const detail = await screen.findByRole('dialog', { name: 'Đơn Q1-P02-000041' });
    // The full order comes from the server: its line and what is still refundable.
    expect(await within(detail).findByText(/Hotdog phô mai/)).toBeTruthy();
    expect(within(detail).getByText('Còn hoàn được 1/2')).toBeTruthy();
    await user.click(within(detail).getByRole('button', { name: 'Hoàn tiền' }));
    const refund = await screen.findByRole('dialog', { name: 'Hoàn tiền đơn Q1-P02-000041' });
    // pos-core gives back what is left: 90,000 paid, 45,000 already refunded.
    expect(within(refund).getAllByText(/45\.000/)).toHaveLength(2);
    await user.click(within(refund).getByRole('button', { name: 'Tiếp tục' }));
    const confirm = await screen.findByRole('dialog', { name: 'Hoàn tiền cho khách?' });
    await user.type(within(confirm).getByRole('textbox'), 'Món nguội');
    await user.click(within(confirm).getByRole('button', { name: 'Hoàn tiền' }));
    await waitFor(async () => {
      const command = (await db.outbox.toArray()).find(
        (entry) => entry.type === 'order.refund' && entry.aggregateId === OTHER.id,
      );
      expect(command?.payload).toMatchObject({
        items: null,
        reason: 'Món nguội',
        returnToStock: false,
        cashSessionId: OPEN_SHIFT.id,
      });
    });
    await waitFor(async () => {
      const [kept] = await listBranchRefunds();
      expect(kept).toMatchObject({
        orderId: OTHER.id,
        invoiceNumber: 'Q1-P02-000041',
        refund: { amount: 45_000, isFull: true, cashSessionId: OPEN_SHIFT.id },
      });
    });
    // The cash left this device's drawer: the shift summary counts it.
    expect((await loadShiftSummary(OPEN_SHIFT)).cashRefunds).toBe(45_000);
  });

  it('keeps the refund of an order of another device disabled offline, with the reason', async () => {
    shiftStore.set(OPEN_SHIFT);
    await renderPage(OrderListPage, {
      path: '/orders',
      permissions: ['order.view'],
      api: branchApi,
    });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000002/);
    await user.click(screen.getByRole('radio', { name: 'Cả chi nhánh' }));
    await screen.findByText(/Q1-P02-000041/);
    await user.click(screen.getByRole('button', { name: 'Xem' }));
    const detail = await screen.findByRole('dialog', { name: 'Đơn Q1-P02-000041' });
    await within(detail).findByText(/Hotdog phô mai/);
    expect(within(detail).getByRole('button', { name: 'Hoàn tiền' })).toHaveProperty(
      'disabled',
      false,
    );
    act(() => {
      networkStore.set('offline');
    });
    expect(
      await within(detail).findByText('Đơn của máy khác chỉ hoàn được khi có mạng.'),
    ).toBeTruthy();
    expect(within(detail).getByRole('button', { name: 'Hoàn tiền' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('reads its own order again from the server and offers only what another device left (D-62)', async () => {
    sessionStore.set({
      userId: staff.userId,
      fullName: staff.fullName,
      roleName: staff.roleName,
      permissions: [...staff.permissions, 'order.refund'],
      limits: staff.limits,
      isOffline: false,
      unlockedAt: '2026-12-02T03:00:00.000Z',
    });
    shiftStore.set(OPEN_SHIFT);
    // Two teas paid on this device (58,000); another device has refunded one of them.
    const local = paidOrder('Q1-P01-000003', 3);
    const line = local.cart.lines[0];
    const mine: LocalOrder = {
      ...local,
      cart: { ...local.cart, lines: line ? [{ ...line, quantity: 2 }] : [] },
      payments: local.payments.map((payment) => ({ ...payment, amount: 58_000 })),
      total: 58_000,
    };
    await saveLocalOrder(mine);
    const [otherLine] = OTHER.lines;
    const onServer: Order = {
      ...OTHER,
      id: mine.id,
      deviceId: DEVICE.deviceId,
      invoiceNumber: 'Q1-P01-000003',
      total: 58_000,
      paidAmount: 58_000,
      refundedAmount: 29_000,
      lines: otherLine
        ? [
            {
              ...otherLine,
              id: line?.id ?? '',
              name: line?.name ?? otherLine.name,
              quantity: 2,
              lineTotal: 58_000,
              refundedQuantity: 1,
              refundedAmount: 29_000,
            },
          ]
        : [],
    };
    const elsewhere: Refund = {
      id: '01930000-0000-7000-8000-0000000000a9',
      code: 'HT-Q1-0009',
      provisionalCode: null,
      orderId: mine.id,
      cashSessionId: OTHER.cashSessionId,
      method: 'cash',
      amount: 29_000,
      isFull: false,
      reason: 'Món nguội',
      returnToStock: false,
      approvedBy: null,
      isOffline: false,
      items: [{ itemId: line?.id ?? '', quantity: 1, amount: 29_000 }],
      businessDate: '2026-12-02',
      occurredAt: '2026-12-02T05:00:00.000Z',
      createdBy: null,
    };
    let reads = 0;
    await renderPage(OrderListPage, {
      path: '/orders',
      permissions: ['order.view'],
      api: (request) => {
        const path = request.path.split('?')[0] ?? '';
        if (path === `/orders/${mine.id}`) {
          reads += 1;
          return { status: 200, body: { data: onServer } };
        }
        if (path === `/orders/${mine.id}/refunds`) {
          return { status: 200, body: { data: [elsewhere] } };
        }
        return null;
      },
    });
    const user = userEvent.setup();
    await screen.findByText(/Q1-P01-000003/);
    await user.type(screen.getByLabelText('Tìm số hoá đơn, số thứ tự, SĐT'), '000003');
    await user.click(screen.getByRole('button', { name: 'Xem' }));
    const detail = await screen.findByRole('dialog', { name: 'Đơn Q1-P01-000003' });
    // The refund given on the other device shows on this device's order.
    expect(await within(detail).findByText(/hoàn trên máy khác/)).toBeTruthy();
    expect(within(detail).getByText('HT-Q1-0009')).toBeTruthy();
    const before = reads;
    await user.click(within(detail).getByRole('button', { name: 'Hoàn tiền' }));
    const refund = await screen.findByRole('dialog', { name: 'Hoàn tiền đơn Q1-P01-000003' });
    // Read again before it opened; pos-core leaves 29,000 of the 58,000 paid, not 58,000.
    expect(reads).toBeGreaterThan(before);
    expect(within(refund).getAllByText(/29\.000/)).toHaveLength(2);
    expect(within(refund).queryByText(/58\.000/)).toBeNull();
    await user.click(within(refund).getByRole('radio', { name: 'Chọn món' }));
    expect(within(refund).getByText('Còn hoàn được 1/2')).toBeTruthy();
  });
});
