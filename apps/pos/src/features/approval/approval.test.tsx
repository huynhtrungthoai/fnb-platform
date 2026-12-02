import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../lib/db';
import {
  DEVICE,
  DEVICE_SECRET,
  IDS,
  makeOfflinePin,
  makeSnapshot,
  makeStaff,
} from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { importDeviceSecret, saveDevice } from '../device/device-store';
import { createDraft, draftStore } from '../sale/draft-store';
import { SalePage } from '../sale/sale-page';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { approversFor, checkApproverPin, meetsRequirement } from './approval';

const cashier = makeStaff();
let manager = makeStaff();

beforeEach(async () => {
  await db.kv.clear();
  await saveDevice(DEVICE, await importDeviceSecret(DEVICE_SECRET));
  manager = makeStaff({
    userId: IDS.manager,
    fullName: 'Trần Minh',
    roleName: { vi: 'Quản lý', en: 'Manager' },
    permissions: [...cashier.permissions, 'order.discount_item', 'order.discount_order'],
    limits: { maxDiscountPercent: 50, maxPayOutAmount: null, maxRefundAmount: null },
    pin: await makeOfflinePin('135790'),
  });
  snapshotStore.set(makeSnapshot({ staff: [cashier, manager] }));
  sessionStore.set({
    userId: cashier.userId,
    fullName: cashier.fullName,
    roleName: cashier.roleName,
    permissions: [...cashier.permissions, 'order.discount_order'],
    limits: cashier.limits,
    isOffline: true,
    unlockedAt: '2026-12-02T03:00:00.000Z',
  });
  draftStore.set(createDraft());
});

afterEach(async () => {
  await db.kv.clear();
});

describe('approval rules (06 sections 5, 6)', () => {
  const requirement = {
    permission: 'order.discount_order' as const,
    limit: { kind: 'maxDiscountPercent' as const, value: 20 },
  };

  it('checks the permission and the limit, and lists who may approve', () => {
    expect(meetsRequirement(cashier, requirement)).toBe(false);
    expect(meetsRequirement(manager, requirement)).toBe(true);
    expect(approversFor(snapshotStore.get(), requirement, IDS.manager)).toEqual([]);
    expect(approversFor(snapshotStore.get(), requirement, IDS.cashier)).toHaveLength(1);
  });

  it('checks the approver PIN offline and locks after five wrong ones', async () => {
    const snapshot = snapshotStore.get();
    expect(await checkApproverPin(snapshot, IDS.manager, '135790')).toBeNull();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect(await checkApproverPin(snapshot, IDS.manager, '000000')).toBe('wrong_pin');
    }
    expect(await checkApproverPin(snapshot, IDS.manager, '000000')).toBe('locked');
    expect(await checkApproverPin(snapshot, IDS.manager, '135790')).toBe('locked');
    expect(await checkApproverPin(snapshot, IDS.cashier, '111111')).toBe('unavailable');
  }, 20_000);
});

describe('discount above the limit (POS-11)', () => {
  // Argon2id runs for real here (offline PIN check, 06 section 7.3); give it room on a busy machine.
  it('applies it once a manager types their PIN, and records who approved', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Trà đào cam sả' }));
    await user.click(screen.getByRole('button', { name: 'Giảm cả đơn' }));
    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: '20%' }));
    await user.type(within(dialog).getByLabelText('Lý do'), 'Khách quen');
    await user.click(within(dialog).getByRole('button', { name: 'Áp dụng' }));
    dialog = await screen.findByRole('dialog', { name: 'Quản lý duyệt tại chỗ' });
    await user.click(within(dialog).getByRole('radio', { name: /Trần Minh/ }));
    for (const digit of '135790') {
      await user.click(within(dialog).getByRole('button', { name: digit }));
    }
    await waitFor(() => {
      expect(draftStore.get().orderDiscount).toMatchObject({
        discount: { kind: 'percent', percent: 20 },
        reason: 'Khách quen',
        approverUserId: IDS.manager,
      });
    });
  }, 20_000);
});
