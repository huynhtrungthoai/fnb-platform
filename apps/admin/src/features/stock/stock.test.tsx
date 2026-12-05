import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS, makeMe, makeMeBranch } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { StockCardPage } from './stock-card-page';
import { StockPage } from './stock-page';

import type { FakeRequest } from '../../test/render-app';
import type { PermissionCode } from '@fnb/contract';

const BUN_ID = '01930000-0000-7000-8000-000000000201';
const level = (branchId: string, quantity: number, minStock: number, status: string) => ({
  branchId,
  quantity,
  minStock,
  isBranchMinStock: branchId === IDS.branchQ3,
  status,
  avgCost: 2800,
  value: quantity * 2800,
  lastMovementAt: '2026-12-05T13:18:00.000Z',
});
const ROW = {
  ingredientId: BUN_ID,
  code: 'NL-002',
  name: { vi: 'Bánh mì hotdog' },
  groupId: null,
  baseUnit: { vi: 'cái' },
  minStock: 120,
  isActive: true,
  levels: [level(IDS.branchQ1, 246, 120, 'ok'), level(IDS.branchQ3, 72, 100, 'low')],
};
const ME = makeMe({
  branches: [
    makeMeBranch({ id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' }, ['inventory.view']),
    makeMeBranch({ id: IDS.branchQ3, code: 'Q3', name: 'Quận 3' }, ['inventory.view']),
  ],
});
const CARD = {
  ingredientId: BUN_ID,
  branchId: IDS.branchQ1,
  from: '2026-12-03',
  to: '2026-12-05',
  openingQuantity: 120,
  lines: [
    {
      id: '01930000-0000-7000-8000-000000000701',
      occurredAt: '2026-12-03T01:30:00.000Z',
      businessDate: '2026-12-03',
      kind: 'receipt',
      sourceType: 'goods_receipt',
      sourceId: '01930000-0000-7000-8000-000000000702',
      sourceCode: 'PN-Q1-0009',
      groupedCount: 1,
      note: null,
      quantity: 300,
      unitCost: 2800,
      value: 840_000,
      balance: 420,
      isNegative: false,
      reversesMovementId: null,
    },
    {
      id: '01930000-0000-7000-8000-000000000703',
      occurredAt: '2026-12-03T05:00:00.000Z',
      businessDate: '2026-12-03',
      kind: 'sale',
      sourceType: 'order',
      sourceId: null,
      sourceCode: null,
      groupedCount: 186,
      note: null,
      quantity: -168,
      unitCost: 2797,
      value: -469_896,
      balance: 252,
      isNegative: false,
      reversesMovementId: null,
    },
  ],
  totalIn: 300,
  totalOut: -168,
  closingQuantity: 252,
  currentQuantity: 252,
  currentAvgCost: 2800,
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/auth/me') {
    return { status: 200, body: { data: ME } };
  }
  if (path === '/inventory/stock') {
    return { status: 200, body: { data: [ROW] } };
  }
  if (path === '/inventory/stock/min-stock') {
    return {
      status: 200,
      body: {
        data: {
          ingredientId: BUN_ID,
          branchId: IDS.branchQ1,
          minStock: 150,
          isBranchMinStock: true,
        },
      },
    };
  }
  if (path === '/inventory/stock-card') {
    return { status: 200, body: { data: CARD } };
  }
  if (path === '/inventory/ingredient-groups' || path === '/inventory/recipes') {
    return { status: 200, body: { data: [] } };
  }
  if (path === '/inventory/ingredients') {
    return {
      status: 200,
      body: {
        data: [
          {
            id: BUN_ID,
            code: 'NL-002',
            name: { vi: 'Bánh mì hotdog' },
            groupId: null,
            baseUnit: { vi: 'cái' },
            minStock: 120,
            note: null,
            isActive: true,
            units: [],
            supplierIds: [],
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      },
    };
  }
  return { status: 404, body: {} };
}

describe('StockPage (M6-15)', () => {
  it('shows each branch against its own minimum and sets the working branch minimum', async () => {
    const { requests } = renderWithApp(
      <StockPage
        filters={{ groupId: '', alertsOnly: false }}
        onFiltersChange={vi.fn()}
        onOpenCard={vi.fn()}
        onOpenStocktakes={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view', 'inventory.receive', 'inventory.view_cost'] },
    );
    const table = await screen.findByRole('table', { name: 'Tồn kho theo nguyên liệu' });
    expect(await within(table).findByRole('columnheader', { name: 'Quận 3' })).toBeTruthy();
    expect(within(table).getByText('72 cái')).toBeTruthy();
    expect(within(table).getByText('Tồn thấp')).toBeTruthy();
    expect(within(table).getByText('tối thiểu 100 cái')).toBeTruthy();
    const user = userEvent.setup();
    await user.click(within(table).getByRole('button', { name: 'tối thiểu 120 cái' }));
    const dialog = await screen.findByRole('dialog');
    const field = within(dialog).getByLabelText('Tồn tối thiểu ở chi nhánh');
    await user.clear(field);
    await user.type(field, '150');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(
      await screen.findByText('Đã lưu tồn tối thiểu của Bánh mì hotdog ở Quận 1.'),
    ).toBeTruthy();
    const saved = requests.find((request) => request.path === '/inventory/stock/min-stock');
    expect(saved?.method).toBe('PUT');
    expect(saved?.body).toEqual({ ingredientId: BUN_ID, minStock: 150 });
  });
});

describe('StockPage minimum stock permission (D-69)', () => {
  const renderWith = (permissions: PermissionCode[]) =>
    renderWithApp(
      <StockPage
        filters={{ groupId: '', alertsOnly: false }}
        onFiltersChange={vi.fn()}
        onOpenCard={vi.fn()}
        onOpenStocktakes={vi.fn()}
      />,
      { handler: api, permissions },
    );

  it('lets whoever manages the shared ingredients set it without inventory.receive', async () => {
    renderWith(['inventory.view', 'inventory.manage_items']);
    const table = await screen.findByRole('table', { name: 'Tồn kho theo nguyên liệu' });
    expect(await within(table).findByRole('button', { name: 'tối thiểu 120 cái' })).toBeTruthy();
  });

  it('only shows it to someone with neither permission', async () => {
    renderWith(['inventory.view']);
    const table = await screen.findByRole('table', { name: 'Tồn kho theo nguyên liệu' });
    expect(await within(table).findByText('tối thiểu 120 cái')).toBeTruthy();
    expect(within(table).queryByRole('button', { name: 'tối thiểu 120 cái' })).toBeNull();
  });
});

describe('StockCardPage (M6-15)', () => {
  it('shows movements with a running balance and grouped sales', async () => {
    renderWithApp(
      <StockCardPage
        filters={{ ingredientId: BUN_ID, from: '2026-12-03', to: '2026-12-05', groupSales: true }}
        onFiltersChange={vi.fn()}
        onBack={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view', 'inventory.view_cost'] },
    );
    const table = await screen.findByRole('table', { name: 'Các dòng thẻ kho' });
    expect(await within(table).findByText('PN-Q1-0009')).toBeTruthy();
    expect(within(table).getByText('186 đơn · trừ theo định lượng')).toBeTruthy();
    expect(within(table).getByText('252 cái')).toBeTruthy();
    expect(screen.getByText('Thẻ kho · Bánh mì hotdog')).toBeTruthy();
  });
});
