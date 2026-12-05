import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { DashboardPage } from './dashboard-page';

import type { FakeRequest } from '../../test/render-app';

const figures = (net: number, orderCount: number, voided = 0) => ({
  net,
  orderCount,
  averageOrder: orderCount > 0 ? Math.round(net / orderCount) : 0,
  guestCount: null,
  voidedAfterKitchen: voided,
});
const Q1 = { id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' };
const Q3 = { id: IDS.branchQ3, code: 'Q3', name: 'Quận 3' };

function dashboard(all: boolean) {
  return {
    // 2026-12-03 is a Thursday.
    businessDate: '2026-12-03',
    generatedAt: '2026-12-03T14:18:00.000Z',
    today: figures(12_480_000, 186, 4),
    yesterday: figures(11_000_000, 170, 2),
    lastWeek: figures(11_556_000, 174),
    hourly: [
      { hour: 10, net: 420_000 },
      { hour: 13, net: 2_240_000 },
    ],
    topProducts: [
      {
        productId: '01930000-0000-7000-8000-000000000301',
        name: { vi: 'Hotdog phô mai' },
        quantity: 64,
      },
    ],
    branches: all
      ? [
          {
            branch: Q1,
            businessDate: '2026-12-03',
            today: figures(8_000_000, 120),
            lastWeek: figures(7_000_000, 100),
          },
          {
            branch: Q3,
            businessDate: '2026-12-03',
            today: figures(4_480_000, 66),
            lastWeek: figures(4_556_000, 74),
          },
        ]
      : [
          {
            branch: Q1,
            businessDate: '2026-12-03',
            today: figures(12_480_000, 186),
            lastWeek: figures(11_556_000, 174),
          },
        ],
    openOrderCount: 3,
    kitchenOrderCount: 2,
    sessions: [
      {
        id: '01930000-0000-7000-8000-000000000401',
        code: 'CA-Q1-0012',
        branch: Q1,
        openedBy: { id: '01930000-0000-7000-8000-000000000501', name: 'Nguyễn Lan' },
        openedAt: '2026-12-03T02:40:00.000Z',
        amount: 6_120_000,
        expectedCash: 3_940_000,
        lastSyncAt: '2026-12-03T14:10:00.000Z',
        rejectedCount: 1,
      },
    ],
  };
}

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/reports/dashboard') {
    return { status: 200, body: { data: dashboard(false) } };
  }
  if (path === '/reports/dashboard/all-branches') {
    return { status: 200, body: { data: dashboard(true) } };
  }
  return { status: 404, body: {} };
}

describe('DashboardPage (M7-02)', () => {
  it('shows today against the same weekday last week, the hours, best sellers and open sessions', async () => {
    const onOpenReports = vi.fn();
    renderWithApp(<DashboardPage onOpenReports={onOpenReports} onOpenBranches={vi.fn()} />, {
      handler: api,
      permissions: ['report.sales'],
    });
    expect(await screen.findByText('+8% so với thứ Năm tuần trước')).toBeTruthy();
    expect(screen.getByText('Món bị huỷ sau khi gửi bếp')).toBeTruthy();
    expect(screen.getByRole('figure', { name: 'Doanh thu theo giờ' })).toBeTruthy();
    expect(screen.getByRole('figure', { name: 'Món bán chạy' })).toBeTruthy();
    const sessions = screen.getByRole('table', { name: 'Ca đang mở' });
    expect(within(sessions).getByText('Nguyễn Lan')).toBeTruthy();
    expect(within(sessions).getByText('1 lệnh bị từ chối')).toBeTruthy();
    expect(screen.getByText('3 đơn chưa thanh toán · 2 đơn đang ở bếp')).toBeTruthy();
    // Without report.all_branches there is no scope switch.
    expect(screen.queryByRole('radiogroup', { name: 'Phạm vi' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Xem báo cáo chi tiết' }));
    expect(onOpenReports).toHaveBeenCalledOnce();
  });

  it('switches to every branch with report.all_branches', async () => {
    const { requests } = renderWithApp(
      <DashboardPage onOpenReports={vi.fn()} onOpenBranches={vi.fn()} />,
      { handler: api, permissions: ['report.sales', 'report.all_branches'], locale: 'en' },
    );
    await screen.findByText('+8% vs last Thursday');
    await userEvent.click(screen.getByRole('radio', { name: 'All branches' }));
    const table = await screen.findByRole('table', { name: 'Today by branch' });
    expect(within(table).getByText('Quận 3')).toBeTruthy();
    expect(requests.some((request) => request.path === '/reports/dashboard/all-branches')).toBe(
      true,
    );
  });

  it('shows an error with a retry', async () => {
    renderWithApp(<DashboardPage onOpenReports={vi.fn()} onOpenBranches={vi.fn()} />, {
      handler: () => ({
        status: 403,
        body: { error: { code: 'PERMISSION_DENIED', requestId: 'x' } },
      }),
      permissions: ['report.sales'],
    });
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });
});
