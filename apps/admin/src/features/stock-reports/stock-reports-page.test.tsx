import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { IDS } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { StockReportsPage } from './stock-reports-page';

import type { FakeRequest } from '../../test/render-app';

const BASE = {
  ingredientId: '01930000-0000-7000-8000-000000000201',
  code: 'NL-002',
  name: { vi: 'Bánh mì hotdog' },
  baseUnit: { vi: 'cái' },
  groupId: null,
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/inventory/reports/stock-movements') {
    return {
      status: 200,
      body: {
        data: {
          branchId: IDS.branchQ1,
          from: '2026-11-06',
          to: '2026-12-05',
          totals: null,
          rows: [
            {
              ...BASE,
              openingQuantity: 120,
              receiptQuantity: 300,
              refundReturnQuantity: 0,
              saleQuantity: 168,
              issueQuantity: 18,
              adjustmentQuantity: 0,
              reversalQuantity: 0,
              inQuantity: 300,
              outQuantity: 186,
              closingQuantity: 234,
              openingValue: null,
              inValue: null,
              outValue: null,
              closingValue: null,
            },
          ],
        },
      },
    };
  }
  if (path === '/inventory/reports/consumption-variance') {
    return {
      status: 200,
      body: {
        data: {
          branchId: IDS.branchQ1,
          from: '2026-11-06',
          to: '2026-12-05',
          countCodes: ['KK-Q1-0004'],
          totals: { theoreticalValue: 470_400, varianceValue: 100_800 },
          rows: [
            {
              ...BASE,
              theoreticalQuantity: 168,
              refundWasteQuantity: 0,
              writeOffQuantity: 18,
              countDifferenceQuantity: -18,
              actualQuantity: 204,
              varianceQuantity: 36,
              variancePercent: 21.4,
              theoreticalValue: 470_400,
              varianceValue: 100_800,
            },
          ],
        },
      },
    };
  }
  if (path === '/inventory/ingredient-groups') {
    return { status: 200, body: { data: [] } };
  }
  return { status: 404, body: {} };
}

describe('StockReportsPage (M6-16)', () => {
  it('shows opening, in, out and closing per ingredient', async () => {
    const { requests } = renderWithApp(
      <StockReportsPage
        filters={{ tab: 'movements', from: '2026-11-06', to: '2026-12-05', groupId: '' }}
        onFiltersChange={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view'] },
    );
    const table = await screen.findByRole('table', { name: 'Nhập–xuất–tồn theo nguyên liệu' });
    expect(await within(table).findByText('234 cái')).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: 'Giá trị cuối' })).toBeNull();
    expect(requests.some((request) => request.path.includes('from=2026-11-06&to=2026-12-05'))).toBe(
      true,
    );
  });

  it('compares consumption by recipe with the stock counts', async () => {
    renderWithApp(
      <StockReportsPage
        filters={{ tab: 'variance', from: '2026-11-06', to: '2026-12-05', groupId: '' }}
        onFiltersChange={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view', 'inventory.view_cost'] },
    );
    const table = await screen.findByRole('table', {
      name: 'Chênh lệch tiêu hao theo nguyên liệu',
    });
    expect(await within(table).findByText(/\+36 cái/)).toBeTruthy();
    expect(screen.getByText('Kiểm kê chốt trong kỳ: KK-Q1-0004.')).toBeTruthy();
  });
});
