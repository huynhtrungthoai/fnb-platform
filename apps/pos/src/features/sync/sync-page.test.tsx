import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../lib/db';
import { DEVICE, IDS, makeSnapshot, makeStaff } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from './snapshot-store';
import { syncEngine } from './sync-engine';
import { SyncPage } from './sync-page';

const staff = makeStaff();

beforeEach(async () => {
  await db.outbox.clear();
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
});

describe('SyncPage (SYNC-05)', () => {
  it('lists refused commands and sends one again', async () => {
    const entry = await syncEngine.outbox.enqueue({
      type: 'order.discard',
      aggregateId: IDS.hotdog,
      payload: { actorUserId: IDS.cashier, approval: null },
    });
    await db.outbox.put({ ...entry, status: 'failed', lastErrorCode: 'VALIDATION_FAILED' });
    await syncEngine.refreshStats();
    await renderPage(SyncPage, { path: '/sync' });
    const user = userEvent.setup();
    expect(await screen.findByText(/order\.discard/)).toBeTruthy();
    expect(screen.getByText('Bị từ chối')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Gửi lại' }));
    await waitFor(async () => {
      expect((await db.outbox.get(entry.id))?.status).not.toBe('failed');
    });
  });

  it('tells an offline sign-in to sign in again online', async () => {
    syncEngine.state.set((current) => ({ ...current, needsOnlineSignIn: true }));
    await renderPage(SyncPage, { path: '/sync' });
    expect(screen.getByRole('alert').textContent).toMatch(/đăng nhập lại khi có mạng/);
  });
});
