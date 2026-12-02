import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { CashSessionsPage } from './cash-sessions-page';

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
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/cash-sessions') {
    return {
      status: 200,
      body: { data: [SESSION], meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 } },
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
});
