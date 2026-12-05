import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { FILTERS, person, Q1 } from './report-test-data';
import { ReportsPage } from './reports-page';

import type { FakeRequest } from '../../test/render-app';

const breakdown = (net: number) => ({
  orderCount: 3,
  guestCount: null,
  gross: net + 20_000,
  discount: 10_000,
  refund: 10_000,
  net,
  serviceCharge: 0,
  surcharge: 5_000,
  tax: 0,
  rounding: -500,
  tip: 20_000,
  collected: net + 15_000,
  averageOrder: Math.round(net / 3),
});

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/reports/sales') {
    const compare = request.path.includes('compare=true');
    return {
      status: 200,
      body: {
        data: {
          from: '2026-12-01',
          to: '2026-12-03',
          branches: [Q1],
          summary: breakdown(300_000),
          previous: compare ? breakdown(250_000) : null,
          series: [
            { period: '2026-12-01', net: 100_000, orderCount: 1 },
            { period: '2026-12-02', net: 200_000, orderCount: 2 },
          ],
          byBranch: [{ branch: Q1, net: 300_000, orderCount: 3, averageOrder: 100_000 }],
          byOrderType: [{ orderType: 'takeaway', net: 300_000, orderCount: 3 }],
          byPaymentMethod: [
            { method: 'cash', amount: 200_000, paymentCount: 2, refund: 10_000, net: 190_000 },
            { method: 'card', amount: 110_000, paymentCount: 1, refund: 0, net: 110_000 },
          ],
          bySession: [
            {
              sessionId: '01930000-0000-7000-8000-000000000401',
              code: 'CA-Q1-0012',
              branch: Q1,
              openedBy: person('Nguyễn Lan'),
              openedAt: '2026-12-01T02:40:00.000Z',
              closedAt: null,
              businessDate: '2026-12-01',
              amount: 310_000,
              paymentCount: 3,
              refund: 10_000,
            },
          ],
          byCashier: [
            { cashier: person('Nguyễn Lan'), amount: 310_000, paymentCount: 3, refund: 0 },
          ],
          byHour: [{ hour: 12, net: 300_000, orderCount: 3, averageNet: 100_000 }],
          byWeekday: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
            weekday,
            net: weekday === 2 ? 300_000 : 0,
            orderCount: weekday === 2 ? 3 : 0,
            dayCount: 1,
            averageNet: weekday === 2 ? 300_000 : 0,
          })),
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('ReportsPage, revenue tab (M7-03)', () => {
  it('breaks revenue down without VAT when there is none and keeps tips apart', async () => {
    renderWithApp(
      <ReportsPage
        filters={FILTERS}
        onFiltersChange={vi.fn()}
        onOpenBranches={vi.fn()}
        onOpenStockReports={vi.fn()}
      />,
      { handler: api, permissions: ['report.sales'] },
    );
    const breakdownCard = (await screen.findByRole('heading', { name: 'Tách doanh thu' })).closest(
      'section',
    );
    expect(breakdownCard).toBeTruthy();
    const card = within(breakdownCard ?? document.body);
    expect(card.getByText('Doanh thu gộp')).toBeTruthy();
    expect(card.queryByText('VAT')).toBeNull();
    expect(card.getByText('Tiền tip (ngoài doanh thu)')).toBeTruthy();
    expect(screen.getByRole('figure', { name: 'Doanh thu thuần theo kỳ' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Theo ca thu ngân' })).toBeTruthy();
    // Only the tabs the caller may open.
    expect(screen.queryByRole('tab', { name: 'Món' })).toBeNull();
  });

  it('compares with the previous period and changes the grouping through the filters', async () => {
    const onFiltersChange = vi.fn();
    renderWithApp(
      <ReportsPage
        filters={{ ...FILTERS, compare: true }}
        onFiltersChange={onFiltersChange}
        onOpenBranches={vi.fn()}
        onOpenStockReports={vi.fn()}
      />,
      { handler: api, permissions: ['report.sales'], locale: 'en' },
    );
    expect(await screen.findAllByText('+20% vs the previous period')).toHaveLength(2);
    await userEvent.click(screen.getByRole('radio', { name: 'Month' }));
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ groupBy: 'month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({ from: expect.any(String), to: expect.any(String) }),
    );
  });
});
