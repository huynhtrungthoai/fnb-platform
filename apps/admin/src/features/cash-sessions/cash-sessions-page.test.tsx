import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createFakeSockets } from '../../test/fake-socket';
import { renderWithApp } from '../../test/render-app';
import { CashSessionsPage } from './cash-sessions-page';
import { useFlaggedRefundToasts } from './use-flagged-refund-toasts';

import type { FakeRequest } from '../../test/render-app';
import type { CashSessionListItem } from '@fnb/contract';

const SESSION: CashSessionListItem = {
  id: '01930000-0000-7000-8000-0000000000f1',
  code: 'CA-Q1-0005',
  provisionalCode: null,
  branchId: '01930000-0000-7000-8000-0000000000b1',
  deviceId: '01930000-0000-7000-8000-0000000000d1',
  cashAccountId: '01930000-0000-7000-8000-0000000000a1',
  status: 'pending_approval',
  businessDate: '2026-12-02',
  openedBy: '01930000-0000-7000-8000-0000000000c1',
  openedAt: '2026-12-02T03:00:00.000Z',
  openingFloat: 500_000,
  closedBy: '01930000-0000-7000-8000-0000000000c1',
  closedAt: '2026-12-02T15:00:00.000Z',
  countedAmount: 600_000,
  expectedAmount: 604_000,
  difference: -4_000,
  closeNote: 'Thối nhầm',
  lastSeq: 12,
  approvedBy: null,
  approvedAt: null,
  approvalNote: null,
  isOffline: false,
  deviceCode: 'Q1-P01',
  openedByName: 'Nguyễn Lan',
  closedByName: 'Nguyễn Lan',
  approvedByName: null,
  revenue: 104_000,
  flaggedRefundCount: 0,
};

const FLAGGED = {
  id: '01930000-0000-7000-8000-0000000000e1',
  code: 'HT-Q1-0002',
  orderId: '01930000-0000-7000-8000-0000000000e2',
  invoiceNumber: 'Q1-P01-000031',
  amount: 45_000,
  cashSessionId: SESSION.id,
  flags: ['REFUND_AFTER_REJECT', 'REFUND_EXCEEDS_PAID'],
};

function api(request: FakeRequest, flagged: (typeof FLAGGED)[] = []) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/cash-sessions') {
    return {
      status: 200,
      body: {
        data: [{ ...SESSION, flaggedRefundCount: flagged.length }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      },
    };
  }
  const report = {
    session: SESSION,
    orderCount: 3,
    revenue: 104_000,
    byMethod: [{ method: 'cash', amount: 104_000 }],
    tips: 0,
    discounts: 0,
    voidedOrders: 0,
    cashRefunds: 0,
    payIn: 0,
    payOut: 0,
    unpaidOrders: 0,
    expectedCash: 604_000,
    counts: [{ denomination: 500_000, quantity: 1 }],
    flaggedRefunds: flagged,
  };
  if (path === `/cash-sessions/${SESSION.id}`) {
    return { status: 200, body: { data: report } };
  }
  if (path === `/cash-sessions/${SESSION.id}/approve`) {
    return {
      status: 200,
      body: { data: { ...report, session: { ...SESSION, status: 'approved' } } },
    };
  }
  return { status: 404, body: {} };
}

describe('CashSessionsPage (CASH-09)', () => {
  it('shows the difference and approves the session with a note', async () => {
    const { requests } = renderWithApp(
      <CashSessionsPage
        filters={{ page: 1, status: 'pending_approval', date: '', selected: SESSION.id }}
        onFiltersChange={vi.fn()}
      />,
      { handler: api, permissions: ['cash.approve_session', 'cash.view_expected'] },
    );
    expect(await screen.findByText(/Thối nhầm/)).toBeTruthy();
    // M3-41: the session is named by its code in the list and the panel.
    expect(screen.getAllByText('CA-Q1-0005').length).toBeGreaterThan(0);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Ghi chú duyệt'), 'Đã nhắc thu ngân');
    await user.click(screen.getByRole('button', { name: 'Duyệt và khoá ca' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Duyệt và khoá ca' }));
    expect(await screen.findByText('Đã duyệt và khoá ca.')).toBeTruthy();
    const approve = requests.find((request) => request.path.endsWith('/approve'));
    expect(approve?.body).toEqual({ note: 'Đã nhắc thu ngân' });
  });

  it('lists the refunds to check and asks for a note before approving (D-66)', async () => {
    const { requests } = renderWithApp(
      <CashSessionsPage
        filters={{ page: 1, status: 'pending_approval', date: '', selected: SESSION.id }}
        onFiltersChange={vi.fn()}
      />,
      {
        handler: (request) => api(request, [FLAGGED]),
        permissions: ['cash.approve_session', 'cash.view_expected'],
      },
    );
    // The list row carries the count; the panel lists each refund with its code and order.
    expect(await screen.findByText('1 lần hoàn cần kiểm tra')).toBeTruthy();
    const warning = await screen.findByRole('alert');
    expect(within(warning).getByText('HT-Q1-0002 · đơn Q1-P01-000031')).toBeTruthy();
    expect(within(warning).getByText(/Máy chủ đã từ chối lần hoàn này/)).toBeTruthy();
    const approve = screen.getByRole('button', { name: 'Duyệt và khoá ca' });
    expect(approve).toHaveProperty('disabled', true);
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText('Ghi chú xác nhận (bắt buộc)'),
      'Đã kiểm tra, khách đã nhận tiền',
    );
    expect(approve).toHaveProperty('disabled', false);
    await user.click(approve);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Duyệt và khoá ca' }));
    // The toast store outlives a test: the previous test's toast may still be there.
    expect((await screen.findAllByText('Đã duyệt và khoá ca.')).length).toBeGreaterThan(0);
    const sent = requests.find((request) => request.path.endsWith('/approve'));
    expect(sent?.body).toEqual({ note: 'Đã kiểm tra, khách đã nhận tiền' });
  });

  it('alerts a manager in realtime about a flagged refund and reloads the sessions', async () => {
    const onView = vi.fn();
    function Alerts() {
      useFlaggedRefundToasts(onView);
      return null;
    }
    const { sockets, createSocket } = createFakeSockets();
    const { api: client, requests } = renderWithApp(
      <>
        <Alerts />
        <CashSessionsPage
          filters={{ page: 1, status: 'pending_approval', date: '', selected: null }}
          onFiltersChange={vi.fn()}
        />
      </>,
      {
        handler: (request) => api(request, [FLAGGED]),
        permissions: ['cash.approve_session'],
        createSocket,
      },
    );
    await screen.findByText('CA-Q1-0005');
    const listLoads = () =>
      requests.filter((request) => request.path.split('?')[0] === '/cash-sessions').length;
    const before = listLoads();
    act(() => {
      client.realtime.connect(null);
    });
    act(() => {
      sockets[0]?.serverEvent('refund.flagged', {
        ...FLAGGED,
        branchId: '01930000-0000-7000-8000-0000000000b1',
      });
    });
    expect(
      await screen.findByText('Lần hoàn HT-Q1-0002 của đơn Q1-P01-000031 cần kiểm tra (45.000 ₫).'),
    ).toBeTruthy();
    await waitFor(() => {
      expect(listLoads()).toBeGreaterThan(before);
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Xem ca' }));
    expect(onView).toHaveBeenCalled();
  });
});
