import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { StocktakePage } from './stocktake-page';
import { StocktakesPage } from './stocktakes-page';

import type { FakeRequest } from '../../test/render-app';

const ingredient = (id: string, code: string, vi: string) => ({
  id,
  code,
  name: { vi },
  groupId: null,
  baseUnit: { vi: 'cái' },
  minStock: 0,
  note: null,
  isActive: true,
  units: [],
  supplierIds: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
});
const BUN = ingredient('01930000-0000-7000-8000-000000000201', 'NL-002', 'Bánh mì hotdog');
const SAUSAGE = ingredient('01930000-0000-7000-8000-000000000202', 'NL-001', 'Xúc xích');
const COUNT = {
  id: '01930000-0000-7000-8000-000000000601',
  branchId: IDS.branchQ1,
  code: 'KK-Q1-0004',
  status: 'open',
  groupIds: null,
  note: null,
  createdBy: null,
  createdAt: '2026-12-05T14:40:00.000Z',
  closedAt: null,
  closedBy: null,
  adjustmentId: null,
  adjustmentCode: null,
  pendingDeductionCount: 3,
  items: [
    {
      ingredientId: BUN.id,
      bookQuantity: 264,
      countedQuantity: 246,
      difference: -18,
      value: -50_400,
      countedAt: '2026-12-05T14:55:00.000Z',
      countedBy: null,
      currentQuantity: 246,
    },
    {
      ingredientId: SAUSAGE.id,
      bookQuantity: null,
      countedQuantity: null,
      difference: null,
      value: null,
      countedAt: null,
      countedBy: null,
      currentQuantity: 412,
    },
  ],
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === `/inventory/stock-counts/${COUNT.id}`) {
    return { status: 200, body: { data: COUNT } };
  }
  if (path === `/inventory/stock-counts/${COUNT.id}/counts`) {
    return { status: 200, body: { data: COUNT } };
  }
  if (path === `/inventory/stock-counts/${COUNT.id}/close`) {
    return {
      status: 200,
      body: { data: { ...COUNT, status: 'closed', adjustmentCode: 'DC-Q1-0003' } },
    };
  }
  if (path === '/inventory/stock-counts') {
    return {
      status: 200,
      body: {
        data: [
          {
            id: COUNT.id,
            code: COUNT.code,
            status: 'open',
            createdAt: COUNT.createdAt,
            closedAt: null,
            itemCount: 2,
            countedCount: 1,
            adjustmentCode: null,
          },
        ],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      },
    };
  }
  if (path === '/inventory/ingredients') {
    return { status: 200, body: { data: [BUN, SAUSAGE] } };
  }
  if (path === '/inventory/ingredient-groups') {
    return { status: 200, body: { data: [] } };
  }
  return { status: 404, body: {} };
}

describe('Stock counts (M6-14)', () => {
  it('lists counts with their progress', async () => {
    const onOpen = vi.fn();
    renderWithApp(
      <StocktakesPage
        filters={{ status: 'all', page: 1 }}
        onFiltersChange={vi.fn()}
        onOpen={onOpen}
      />,
      { handler: api, permissions: ['inventory.view', 'inventory.count'] },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách phiếu kiểm kê' });
    expect(await within(table).findByText('1 / 2 dòng')).toBeTruthy();
    await userEvent.setup().click(within(table).getByRole('button', { name: 'KK-Q1-0004' }));
    expect(onOpen).toHaveBeenCalledWith(COUNT.id);
  });

  it('warns about pending deductions, saves counts and closes into one adjustment', async () => {
    const { requests } = renderWithApp(<StocktakePage countId={COUNT.id} onBack={vi.fn()} />, {
      handler: api,
      permissions: ['inventory.view', 'inventory.count', 'inventory.view_cost'],
    });
    expect(
      await screen.findByText(/Còn 3 đơn đã thanh toán trong 7 ngày chưa trừ kho/),
    ).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Các dòng kiểm kê' });
    expect(within(table).getByText('-18 cái')).toBeTruthy();
    expect(within(table).getByText('Thiếu')).toBeTruthy();
    const user = userEvent.setup();
    await user.type(within(table).getByLabelText('Số đếm của Xúc xích'), '410');
    await user.click(screen.getByRole('button', { name: 'Lưu số đếm' }));
    expect(await screen.findByText('Đã lưu 1 số đếm.')).toBeTruthy();
    const saved = requests.find((request) => request.path.endsWith('/counts'));
    expect(saved?.body).toEqual({ items: [{ ingredientId: SAUSAGE.id, countedQuantity: 410 }] });

    await user.click(screen.getByRole('button', { name: 'Chốt kiểm kê' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chốt kiểm kê KK-Q1-0004?' });
    await user.type(within(dialog).getByLabelText('Ghi chú điều chỉnh'), 'Bánh ẩm mốc');
    await user.click(within(dialog).getByRole('button', { name: 'Chốt và ghi sổ' }));
    expect(await screen.findByText('Đã chốt, tạo phiếu điều chỉnh DC-Q1-0003.')).toBeTruthy();
    const closed = requests.find((request) => request.path.endsWith('/close'));
    expect(closed?.body).toEqual({ note: 'Bánh ẩm mốc' });
  });
});
