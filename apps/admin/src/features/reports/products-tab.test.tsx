import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { ProductsTab } from './products-tab';
import { FILTERS, Q1 } from './report-test-data';

import type { FakeRequest } from '../../test/render-app';

const HOTDOG = '01930000-0000-7000-8000-000000000301';
const TEA = '01930000-0000-7000-8000-000000000302';
const FRIES = '01930000-0000-7000-8000-000000000303';

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/reports/products') {
    return {
      status: 200,
      body: {
        data: {
          from: '2026-12-01',
          to: '2026-12-03',
          branches: [Q1],
          products: [
            {
              productId: HOTDOG,
              name: { vi: 'Hotdog phô mai' },
              categoryId: null,
              quantity: 64,
              refundedQuantity: 1,
              revenue: 2_880_000,
            },
            {
              productId: TEA,
              name: { vi: 'Trà đào' },
              categoryId: null,
              quantity: 12,
              refundedQuantity: 0,
              revenue: 348_000,
            },
            {
              productId: FRIES,
              name: { vi: 'Khoai tây' },
              categoryId: null,
              quantity: 0,
              refundedQuantity: 0,
              revenue: 0,
            },
          ],
          categories: [{ categoryId: null, name: null, quantity: 76, revenue: 3_228_000 }],
          modifiers: [
            {
              modifierId: '01930000-0000-7000-8000-000000000311',
              name: { vi: 'Thêm phô mai' },
              groupName: { vi: 'Topping' },
              quantity: 20,
              revenue: 200_000,
            },
          ],
        },
      },
    };
  }
  if (path === '/reports/products/margins') {
    return {
      status: 200,
      body: {
        data: {
          from: '2026-12-01',
          to: '2026-12-03',
          branches: [Q1],
          rows: [
            {
              productId: HOTDOG,
              quantity: 64,
              costedQuantity: 64,
              revenue: 2_880_000,
              cost: 900_000,
              margin: 1_980_000,
              marginPercent: 68.8,
            },
            {
              productId: TEA,
              quantity: 12,
              costedQuantity: 0,
              revenue: 0,
              cost: 0,
              margin: 0,
              marginPercent: null,
            },
          ],
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('ProductsTab (M7-04)', () => {
  it('ranks products with margins for report.view_cost and sorts slow sellers first', async () => {
    renderWithApp(<ProductsTab filters={FILTERS} />, {
      handler: api,
      permissions: ['report.products', 'report.view_cost'],
    });
    const table = await screen.findByRole('table', { name: 'Món bán chạy và bán chậm' });
    expect(await within(table).findByText('Hotdog phô mai')).toBeTruthy();
    expect(within(table).getByText('Chưa có định lượng')).toBeTruthy();
    expect(screen.getByText(/Một số món chưa có định lượng/)).toBeTruthy();
    expect(screen.getByText('Thêm phô mai')).toBeTruthy();
    expect(screen.getByText('Món đã xoá')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Bán chậm' }));
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1] ?? table).getByText('Khoai tây')).toBeTruthy();
  });

  it('has no margin column nor margin call without report.view_cost', async () => {
    const { requests } = renderWithApp(<ProductsTab filters={FILTERS} />, {
      handler: api,
      permissions: ['report.products'],
    });
    const table = await screen.findByRole('table', { name: 'Món bán chạy và bán chậm' });
    await within(table).findByText('Hotdog phô mai');
    expect(within(table).queryByRole('columnheader', { name: 'Lãi gộp' })).toBeNull();
    expect(requests.some((request) => request.path.startsWith('/reports/products/margins'))).toBe(
      false,
    );
  });
});
