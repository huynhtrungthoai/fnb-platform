import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { createMenuIndex } from '@fnb/pos-core';

import { DEVICE, IDS, makeSnapshot, makeStaff, MENU } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { addSelection, createDraft, draftStore } from '../sale/draft-store';
import { sessionStore } from '../session/session-store';
import { shiftStore } from '../shift/shift-store';
import { snapshotStore } from '../sync/snapshot-store';
import { PaymentPage } from './payment-page';

const staff = makeStaff();

beforeEach(() => {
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
  draftStore.set(createDraft());
  addSelection(createMenuIndex(MENU), {
    productId: IDS.tea,
    variantId: null,
    modifiers: [],
    quantity: 1,
    note: null,
  });
});

describe('PaymentPage', () => {
  it('asks for an open shift first', async () => {
    shiftStore.set(null);
    await renderPage(PaymentPage, { path: '/payment' });
    expect(screen.getByText('Chưa mở ca thu ngân')).toBeTruthy();
  });

  it('takes cash with a quick amount, shows the change and goes to the paid screen', async () => {
    shiftStore.set({
      id: '00000000-0000-7000-8000-000000000555',
      status: 'open',
      code: null,
      openedAt: '2026-12-02T02:00:00.000Z',
      openedBy: staff.userId,
      openedByName: staff.fullName,
      openingFloat: 0,
      movements: [],
      closedAt: null,
      countedAmount: null,
      note: null,
    });
    await renderPage(PaymentPage, { path: '/payment' });
    const user = userEvent.setup();
    const quick = screen.getByRole('group', { name: 'Số tiền gợi ý' });
    await user.click(within(quick).getByRole('button', { name: /50\.000/ }));
    expect(screen.getByText('Tiền thừa').parentElement?.textContent).toMatch(/21\.000/);
    await user.click(screen.getByRole('button', { name: /Xác nhận thu/ }));
    await waitFor(() => {
      expect(screen.getByText('route:/paid/$id')).toBeTruthy();
    });
    expect(draftStore.get().cart.lines).toHaveLength(0);
  });
});
