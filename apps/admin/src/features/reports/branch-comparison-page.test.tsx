import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { BranchComparisonPage } from './branch-comparison-page';

import type { FakeRequest } from '../../test/render-app';

const figures = (net: number, orderCount: number, cashDifference = 0) => ({
  net,
  orderCount,
  averageOrder: Math.round(net / orderCount),
  cash: Math.round(net * 0.6),
  nonCash: net - Math.round(net * 0.6),
  discount: 180_000,
  voidedAfterKitchen: 2,
  refund: 0,
  cashDifference,
});

function api(request: FakeRequest) {
  if (request.path.startsWith('/reports/branches')) {
    return {
      status: 200,
      body: {
        data: {
          date: '2026-12-03',
          rows: [
            {
              branch: { id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' },
              figures: figures(6_120_000, 92),
              lastWeekNet: 5_666_000,
              state: 'closed',
              flaggedOrderCount: 0,
            },
            {
              branch: { id: IDS.branchQ3, code: 'Q3', name: 'Thủ Đức' },
              figures: figures(2_150_000, 30, -50_000),
              lastWeekNet: 1_920_000,
              state: 'difference',
              flaggedOrderCount: 1,
            },
          ],
          total: figures(8_270_000, 122, -50_000),
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('BranchComparisonPage (M7-02)', () => {
  it('compares the branches of a day with a total row and flags what to check', async () => {
    const onOpenControl = vi.fn();
    renderWithApp(
      <BranchComparisonPage
        date="2026-12-03"
        onDateChange={vi.fn()}
        onOpenControl={onOpenControl}
      />,
      { handler: api, permissions: ['report.sales', 'report.all_branches'] },
    );
    const table = await screen.findByRole('table', { name: 'Chỉ số theo chi nhánh · 03/12/2026' });
    expect(await within(table).findByText('Tổng')).toBeTruthy();
    expect(within(table).getAllByText('Thủ Đức')).toHaveLength(1);
    expect(screen.getByText('Lệch quỹ')).toBeTruthy();
    expect(screen.getByText('Đã chốt ngày')).toBeTruthy();
    expect(screen.getByText('+8% so với thứ Năm tuần trước')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Xem chi tiết' }));
    expect(onOpenControl).toHaveBeenCalledOnce();
  });

  it('says only the working branch is shown without report.all_branches', async () => {
    renderWithApp(<BranchComparisonPage date="2026-12-03" onDateChange={vi.fn()} />, {
      handler: api,
      permissions: ['report.sales'],
      locale: 'en',
    });
    expect(
      await screen.findByText(
        'Figures of the working branch; seeing other branches needs report.all_branches.',
      ),
    ).toBeTruthy();
  });
});
