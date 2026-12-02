import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../lib/db';
import { DEVICE, makeSnapshot, makeStaff } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { summarizeShift } from './shift-actions';
import { ShiftPage } from './shift-page';
import { shiftStore } from './shift-store';

import type { LocalShift } from './shift-store';
import type { PermissionCode } from '@fnb/contract';

const staff = makeStaff();
const DEVICE_CODE = makeSnapshot().device.code;
const CASHIER: PermissionCode[] = ['cash.open_session', 'cash.close_session', 'cash.pay_in_out'];

beforeEach(async () => {
  await db.orders.clear();
  await db.drafts.clear();
  deviceStore.set(DEVICE);
  sessionStore.set({
    userId: staff.userId,
    fullName: staff.fullName,
    roleName: staff.roleName,
    permissions: staff.permissions,
    limits: staff.limits,
    isOffline: true,
    unlockedAt: '2026-12-02T03:00:00.000Z',
  });
  snapshotStore.set(makeSnapshot());
  shiftStore.set(null);
});

const openShift = (openingFloat: number): LocalShift => ({
  id: '00000000-0000-7000-8000-000000000555',
  status: 'open',
  code: null,
  openedAt: '2026-12-02T02:00:00.000Z',
  openedBy: staff.userId,
  openedByName: staff.fullName,
  openingFloat,
  movements: [
    {
      id: 'm1',
      kind: 'pay_out',
      amount: 50_000,
      reason: 'Mua đá',
      at: '2026-12-02T03:00:00.000Z',
      byName: staff.fullName,
      approverUserId: null,
      code: null,
    },
  ],
  closedAt: null,
  countedAmount: null,
  note: null,
});

describe('summarizeShift', () => {
  it('adds the cash sales and movements to the opening float', () => {
    expect(summarizeShift(openShift(500_000), [])).toMatchObject({
      payOuts: 50_000,
      expectedCash: 450_000,
    });
  });
});

describe('ShiftPage (14 "Luồng trên POS")', () => {
  it('opens a shift with the counted float, offline', async () => {
    await renderPage(ShiftPage, { path: '/shift', permissions: CASHIER });
    const user = userEvent.setup();
    const notes = screen.getByRole('group', { name: 'Số tờ 200000' });
    await user.click(within(notes).getByRole('button', { name: 'Tăng số lượng' }));
    await user.click(screen.getByRole('button', { name: 'Mở ca' }));
    await waitFor(() => {
      expect(shiftStore.get()).toMatchObject({ status: 'open', openingFloat: 200_000 });
    });
    const outbox = await db.outbox.toArray();
    expect(outbox.map((entry) => entry.type)).toContain('cash_session.open');
    // M3-41: offline, the shift shows the device's provisional code until the server answers.
    const open = outbox.find((entry) => entry.type === 'cash_session.open');
    const code = `CA-${DEVICE_CODE}-${String(open?.seq ?? 0).padStart(4, '0')}`;
    expect(shiftStore.get()?.code).toBe(code);
    expect(await screen.findByText(code)).toBeTruthy();
    expect(screen.getByText('Số tạm')).toBeTruthy();
  });

  it('counts blind without cash.view_expected, but asks a note when the cash differs (D-47)', async () => {
    shiftStore.set(openShift(500_000));
    await renderPage(ShiftPage, { path: '/shift', permissions: CASHIER });
    const user = userEvent.setup();
    expect(screen.queryByText('Tiền mặt dự kiến')).toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Đóng ca' })[0] ?? document.body);
    expect(screen.getByLabelText('Ghi chú chênh lệch (bắt buộc)')).toBeTruthy();
    const close = screen.getAllByRole('button', { name: 'Đóng ca' }).at(-1);
    expect(close?.hasAttribute('disabled')).toBe(true);
    await user.type(screen.getByLabelText('Ghi chú chênh lệch (bắt buộc)'), 'Thiếu tiền lẻ');
    await user.click(close ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'Đóng ca này?' });
    await user.click(within(dialog).getByRole('button', { name: 'Đóng ca' }));
    await waitFor(() => {
      expect(shiftStore.get()).toMatchObject({ status: 'closed', note: 'Thiếu tiền lẻ' });
    });
  });

  it('shows the expected cash and the difference to people with cash.view_expected', async () => {
    shiftStore.set(openShift(500_000));
    await renderPage(ShiftPage, {
      path: '/shift',
      permissions: [...CASHIER, 'cash.view_expected'],
    });
    expect(await screen.findByText('Tiền mặt dự kiến')).toBeTruthy();
  });
});
