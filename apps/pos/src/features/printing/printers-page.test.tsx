import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../lib/db';
import { DEVICE, makeSnapshot, makeStaff } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { normalizeLanAddress } from './printer-form';
import { printersStore, savePrinters } from './printer-store';
import { PrintersPage } from './printers-page';
import { printQueue } from './printing';
import { previewOutput } from './transport';

const staff = makeStaff();

beforeEach(async () => {
  await db.printJobs.clear();
  await savePrinters([]);
  previewOutput.set([]);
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
});

describe('normalizeLanAddress (PRINT-12)', () => {
  it('adds the default port and refuses bad addresses', () => {
    expect(normalizeLanAddress('192.168.1.50')).toBe('192.168.1.50:9100');
    expect(normalizeLanAddress('192.168.1.50:9101')).toBe('192.168.1.50:9101');
    expect(normalizeLanAddress('192.168.1.300')).toBeNull();
    expect(normalizeLanAddress('printer.local')).toBeNull();
  });
});

describe('PrintersPage (PRINT-10 → 18)', () => {
  it('previews the branch template on K57 and K80 (PRINT-23, M3-32)', async () => {
    snapshotStore.set(
      makeSnapshot({
        receiptTemplate: {
          blocks: {
            logo: false,
            storeInfo: true,
            taxCode: false,
            vat: false,
            queueNumber: true,
            wifi: true,
            transferQr: false,
            greeting: true,
          },
          greeting: { vi: 'Hẹn gặp lại' },
          wifi: 'QuanNgon · 12345678',
          language: 'vi',
          copies: 1,
          fontSize: 'normal',
        },
      }),
    );
    await renderPage(PrintersPage, { path: '/printers', permissions: ['printer.manage'] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Xem trước mẫu in' }));
    const dialog = await screen.findByRole('dialog');
    const k57 = within(dialog).getByRole('figure', { name: /K57/ });
    expect(k57.textContent).toMatch(/QuanNgon · 12345678/);
    expect(k57.textContent).toMatch(/Hẹn gặp lại/);
    expect(within(dialog).getByRole('figure', { name: /K80/ })).toBeTruthy();
  });

  it('starts a printer from one declared on Admin (PRINT-12, M3-29)', async () => {
    snapshotStore.set(
      makeSnapshot({
        printers: [
          {
            id: '0190a000-0000-7000-8000-0000000000f1',
            branchId: '0190a000-0000-7000-8000-0000000000f2',
            name: 'Máy in quầy LAN',
            paper: 'k57',
            connection: 'lan',
            address: '192.168.1.50:9100',
            renderMode: 'text',
            charsPerLine: null,
            hasDrawer: true,
            isActive: true,
            updatedAt: '2026-12-02T00:00:00.000Z',
          },
        ],
      }),
    );
    await renderPage(PrintersPage, { path: '/printers', permissions: ['printer.manage'] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm máy in' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Máy in quầy LAN' }));
    expect(within(dialog).getByLabelText<HTMLInputElement>('Tên máy in').value).toBe(
      'Máy in quầy LAN',
    );
    expect(within(dialog).getByRole('radio', { name: 'K57' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('adds a printer, saves it on the device and prints a test page', async () => {
    await renderPage(PrintersPage, { path: '/printers', permissions: ['printer.manage'] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm máy in' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Tên máy in'), 'Máy quầy');
    await user.click(within(dialog).getByRole('radio', { name: 'K57' }));
    await user.click(within(dialog).getByRole('radio', { name: 'Chữ (nhanh)' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu và in thử' }));
    await waitFor(() => {
      expect(printersStore.get()).toMatchObject([
        { name: 'Máy quầy', paper: 'k57', roles: ['bill'] },
      ]);
    });
    await printQueue.run();
    expect(previewOutput.get()).toHaveLength(1);
  });

  it('keeps a failed LAN job in the queue until the cashier prints it again or cancels it', async () => {
    await savePrinters([
      {
        id: 'lan',
        name: 'Máy LAN',
        connection: 'lan',
        address: '192.168.1.50:9100',
        paper: 'k80',
        renderMode: 'text',
        charsPerLine: null,
        roles: ['bill'],
        isFallback: false,
        stationIds: [],
        fallbackStationIds: [],
        hasDrawer: false,
      },
    ]);
    await printQueue.enqueue({ printerId: 'lan', kind: 'test', document: null });
    await printQueue.run();
    await renderPage(PrintersPage, { path: '/printers', permissions: [] });
    const user = userEvent.setup();
    const queue = screen.getByRole('region', { name: 'Hàng đợi in' });
    expect(await within(queue).findByText('Lỗi')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thêm máy in' })).toBeNull();
    await user.click(within(queue).getByRole('button', { name: 'Huỷ lệnh in' }));
    await waitFor(async () => {
      expect(await printQueue.list()).toEqual([]);
    });
  });
});
