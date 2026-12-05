import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { DEVICE, makeSnapshot, makeStaff } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { createDraft, draftStore } from './draft-store';
import { parkedStore } from './parked-drafts';
import { SalePage } from './sale-page';

beforeEach(() => {
  deviceStore.set(DEVICE);
  const staff = makeStaff();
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
});

describe('SalePage', () => {
  it('adds a simple product, counts it on the tile and totals the cart', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Trà đào cam sả' }));
    await user.click(screen.getByRole('button', { name: 'Trà đào cam sả, đã có 1 trong đơn' }));
    expect(screen.getByRole('button', { name: 'Trà đào cam sả, đã có 2 trong đơn' })).toBeTruthy();
    expect(draftStore.get().cart.lines).toHaveLength(1);
    expect(draftStore.get().cart.lines[0]?.quantity).toBe(2);
    expect(screen.getAllByText(/58\.000/).length).toBeGreaterThan(0);
  });

  it('filters by category and by an accent-free search', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Đồ uống' }));
    expect(screen.queryByRole('button', { name: /Burger bò/ })).toBeNull();
    await user.type(screen.getByLabelText('Tìm món theo tên hoặc mã'), 'burger bo');
    expect(screen.getByRole('button', { name: /Burger bò/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Trà đào/ })).toBeNull();
  });

  it('shows sold-out products as inert and discards the draft after a confirmation', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: /Khoai tây chiên/ }).hasAttribute('disabled')).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: 'Trà đào cam sả' }));
    const draftId = draftStore.get().id;
    await user.click(screen.getByRole('button', { name: 'Huỷ đơn' }));
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      await user.click(within(dialog).getByRole('button', { name: 'Huỷ đơn' }));
    });
    expect(draftStore.get().cart.lines).toHaveLength(0);
    expect(draftStore.get().id).not.toBe(draftId);
  });

  it('shows the payment button only with payment.take (M7-09)', async () => {
    await renderPage(SalePage, { permissions: ['order.create'] });
    expect(screen.queryByRole('button', { name: /^Thanh toán/ })).toBeNull();
    cleanup();
    await renderPage(SalePage, { permissions: ['order.create', 'payment.take'] });
    expect(screen.getByRole('button', { name: /^Thanh toán/ })).toBeTruthy();
  });

  it('parks an order with its customer and opens it again (POS-05 → 07)', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Trà đào cam sả' }));
    await user.click(screen.getByRole('button', { name: 'Khách' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Tên khách'), 'Chị Mai');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(draftStore.get().customerName).toBe('Chị Mai');
    const parkedId = draftStore.get().id;
    await user.click(screen.getByRole('button', { name: 'Lưu tạm' }));
    await waitFor(() => {
      expect(parkedStore.get().map((draft) => draft.id)).toContain(parkedId);
    });
    expect(draftStore.get().cart.lines).toHaveLength(0);
    expect(parkedStore.get()[0]?.invoiceNumber).toMatch(/^Q1-P01-/);
    await user.click(screen.getByRole('button', { name: 'Đơn đang làm' }));
    const list = await screen.findByRole('dialog');
    await user.click(within(list).getByRole('button', { name: 'Mở' }));
    await waitFor(() => {
      expect(draftStore.get().id).toBe(parkedId);
    });
  });

  it('asks the price of a market-price product (POS-08)', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Cá theo cân' }));
    const dialog = await screen.findByRole('dialog');
    for (const key of ['1', '2', '0', '000']) {
      await user.click(within(dialog).getByRole('button', { name: key }));
    }
    await user.click(within(dialog).getByRole('button', { name: 'Thêm vào đơn' }));
    expect(draftStore.get().cart.lines[0]?.unitPrice).toBe(120_000);
  });
});
