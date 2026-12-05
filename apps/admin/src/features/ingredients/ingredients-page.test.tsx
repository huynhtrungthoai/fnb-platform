import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { DEFAULT_INGREDIENT_FILTERS, IngredientsPage } from './ingredients-page';

import type { FakeRequest } from '../../test/render-app';

const GROUP = {
  id: '01930000-0000-7000-8000-0000000000a1',
  name: { vi: 'Bánh' },
  sortOrder: 0,
  ingredientCount: 1,
};
const SUPPLIER = {
  id: '01930000-0000-7000-8000-0000000000c1',
  name: 'Lò bánh Đức Phát',
  contactName: 'Chị Mai',
  phone: '0912 556 778',
  email: null,
  address: null,
  taxCode: null,
  note: null,
  isActive: true,
  ingredientIds: ['01930000-0000-7000-8000-0000000000b2'],
  lastReceiptAt: '2026-12-01T02:00:00.000Z',
  lastReceiptTotal: 1_680_000,
  updatedAt: '2026-12-01T02:00:00.000Z',
};
const BREAD = {
  id: '01930000-0000-7000-8000-0000000000b2',
  code: 'NL-002',
  name: { vi: 'Bánh mì hotdog', en: 'Hotdog bun' },
  groupId: GROUP.id,
  baseUnit: { vi: 'cái', en: 'pc' },
  minStock: 300,
  note: null,
  isActive: true,
  units: [
    { id: '01930000-0000-7000-8000-0000000000d1', name: { vi: 'túi' }, factor: 10, sortOrder: 0 },
  ],
  supplierIds: [SUPPLIER.id],
  updatedAt: '2026-12-01T02:00:00.000Z',
};
const STOCK = {
  ingredientId: BREAD.id,
  code: BREAD.code,
  name: BREAD.name,
  groupId: GROUP.id,
  baseUnit: BREAD.baseUnit,
  minStock: 300,
  isActive: true,
  levels: [
    {
      branchId: IDS.branchQ1,
      quantity: 264,
      status: 'low',
      minStock: 300,
      isBranchMinStock: false,
      avgCost: 2800,
      value: 739_200,
      lastMovementAt: null,
    },
  ],
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/inventory/ingredients' && request.method === 'GET') {
    return { status: 200, body: { data: [BREAD] } };
  }
  if (path === '/inventory/ingredients' && request.method === 'POST') {
    return {
      status: 201,
      body: { data: { ...BREAD, id: '01930000-0000-7000-8000-0000000000b9' } },
    };
  }
  if (path === '/inventory/ingredient-groups') {
    return { status: 200, body: { data: [GROUP] } };
  }
  if (path === '/inventory/suppliers') {
    return { status: 200, body: { data: [SUPPLIER] } };
  }
  if (path === '/inventory/stock') {
    return { status: 200, body: { data: [STOCK] } };
  }
  return { status: 404, body: {} };
}

describe('IngredientsPage (M6-11)', () => {
  it('lists ingredients with their stock status and adds one with a purchase unit', async () => {
    const { requests } = renderWithApp(
      <IngredientsPage filters={DEFAULT_INGREDIENT_FILTERS} onFiltersChange={vi.fn()} />,
      {
        handler: api,
        permissions: ['inventory.view', 'inventory.manage_items', 'inventory.view_cost'],
      },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách nguyên liệu' });
    expect(await within(table).findByText('Bánh mì hotdog')).toBeTruthy();
    expect(within(table).getByText('cái · túi = 10 cái')).toBeTruthy();
    expect(await within(table).findByText('Tồn thấp')).toBeTruthy();
    expect(within(table).getByText('264 cái')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('1 nguyên liệu dưới mức tối thiểu');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm nguyên liệu' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Mã nguyên liệu'), 'nl-003');
    await user.type(within(dialog).getByLabelText('Tên nguyên liệu (VI)'), 'Phô mai lát');
    await user.type(within(dialog).getByLabelText('Đơn vị cơ sở (VI)'), 'g');
    await user.click(within(dialog).getByRole('button', { name: 'Thêm đơn vị mua' }));
    await user.type(within(dialog).getByLabelText('Đơn vị mua 1 (VI)'), 'kg');
    await user.type(within(dialog).getByLabelText('Bằng'), '1000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã thêm Phô mai lát.')).toBeTruthy();
    const created = requests.find(
      (request) => request.method === 'POST' && request.path === '/inventory/ingredients',
    );
    expect(created?.body).toMatchObject({
      code: 'NL-003',
      name: { vi: 'Phô mai lát' },
      baseUnit: { vi: 'g' },
      units: [{ name: { vi: 'kg' }, factor: 1000 }],
    });
  });

  it('shows suppliers and hides editing without the permission', async () => {
    renderWithApp(
      <IngredientsPage
        filters={{ ...DEFAULT_INGREDIENT_FILTERS, tab: 'suppliers' }}
        onFiltersChange={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view'] },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách nhà cung cấp' });
    expect(await within(table).findByText('Lò bánh Đức Phát')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thêm nhà cung cấp' })).toBeNull();
  });
});
