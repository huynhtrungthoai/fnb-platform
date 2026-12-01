import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { setSelectedBranchId } from '../../lib/branch-store';
import { IDS, makeMe, makeMeBranch } from '../../test/fixtures';
import { errorBody, renderWithApp } from '../../test/render-app';
import { DEFAULT_PRODUCT_FILTERS, ProductsListPage } from './products-list-page';

import type { FakeRequest } from '../../test/render-app';
import type { Category, Product } from '@fnb/contract';

const CATEGORY: Category = {
  id: '01930000-0000-7000-8000-0000000000c1',
  parentId: null,
  name: { vi: 'Hotdog' },
  imageMediaId: null,
  color: 'red',
  sortOrder: 0,
  showOnPos: true,
  showOnline: true,
  productCount: 2,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const product = (values: Partial<Product>): Product => ({
  id: '01930000-0000-7000-8000-0000000000d1',
  categoryId: CATEGORY.id,
  sku: 'HD-001',
  name: { vi: 'Hotdog cổ điển', en: 'Classic hotdog' },
  description: null,
  imageMediaId: null,
  kind: 'standard',
  price: 35_000,
  unit: null,
  taxRatePercent: null,
  isActive: true,
  sortOrder: 0,
  variants: [],
  modifierGroupIds: [],
  atBranch: { isEnabled: true, price: 39_000, variantPrices: {}, soldOut: null },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...values,
});
const CLASSIC = product({});
const DOUBLE = product({
  id: '01930000-0000-7000-8000-0000000000d2',
  sku: 'BG-003',
  name: { vi: 'Burger bò phô mai đôi' },
  price: 79_000,
  atBranch: {
    isEnabled: true,
    price: null,
    variantPrices: {},
    soldOut: { since: '2026-12-01T01:47:00.000Z', until: null },
  },
});

function api() {
  const me = makeMe({
    branches: [makeMeBranch({ id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' }, ['menu.view'])],
    businessPermissions: ['menu.manage'],
  });
  return (request: FakeRequest) => {
    const { method, path } = request;
    if (path === '/auth/me') {
      return { status: 200, body: { data: me } };
    }
    if (path === '/categories') {
      return { status: 200, body: { data: [CATEGORY] } };
    }
    if (path.endsWith('/menu/version')) {
      return {
        status: 200,
        body: {
          data: { branchId: IDS.branchQ1, version: 17, updatedAt: '2026-12-01T02:15:00.000Z' },
        },
      };
    }
    if (method === 'GET' && path.startsWith('/products?')) {
      return {
        status: 200,
        body: { data: [CLASSIC, DOUBLE], meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 } },
      };
    }
    if (method === 'DELETE') {
      return { status: 204 };
    }
    return { status: 404, body: errorBody('NOT_FOUND') };
  };
}

describe('ProductsListPage', () => {
  it('lists products with branch prices, sold-out marks and the menu version', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const { requests } = renderWithApp(
      <ProductsListPage
        filters={DEFAULT_PRODUCT_FILTERS}
        onFiltersChange={vi.fn()}
        onCreate={vi.fn()}
        onOpen={vi.fn()}
      />,
      { handler: api(), permissions: ['menu.view', 'menu.manage'] },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách món' });
    expect(await within(table).findByText('Hotdog cổ điển')).toBeTruthy();
    expect(within(table).getByText(/39\.000/)).toBeTruthy();
    expect(within(table).getByText('Tạm hết')).toBeTruthy();
    expect(within(table).getByText('Thiếu tên tiếng Anh')).toBeTruthy();
    expect(await screen.findByText(/phiên bản 17/)).toBeTruthy();
    const list = requests.find((request) => request.path.startsWith('/products?'));
    expect(list?.path).toContain(`branchId=${IDS.branchQ1}`);
  });

  it('turns the status filter into the branch availability query', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const { requests } = renderWithApp(
      <ProductsListPage
        filters={{ ...DEFAULT_PRODUCT_FILTERS, status: 'soldOut' }}
        onFiltersChange={vi.fn()}
        onCreate={vi.fn()}
        onOpen={vi.fn()}
      />,
      { handler: api(), permissions: ['menu.view'] },
    );
    await waitFor(() => {
      const list = requests.find((request) => request.path.startsWith('/products?'));
      expect(list?.path).toContain('availability=sold_out');
    });
    expect(screen.queryByRole('button', { name: /Thao tác với/ })).toBeNull();
  });

  it('asks before deleting a product', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const { requests } = renderWithApp(
      <ProductsListPage
        filters={DEFAULT_PRODUCT_FILTERS}
        onFiltersChange={vi.fn()}
        onCreate={vi.fn()}
        onOpen={vi.fn()}
      />,
      { handler: api(), permissions: ['menu.view', 'menu.manage'] },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Thao tác với Hotdog cổ điển' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Xoá món' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xoá món Hotdog cổ điển?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Xoá món' }));
    expect(await screen.findByText('Đã xoá Hotdog cổ điển.')).toBeTruthy();
    expect(requests.some((request) => request.method === 'DELETE')).toBe(true);
  });

  it('opens the form from the add button and from a product name', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const onCreate = vi.fn();
    const onOpen = vi.fn();
    renderWithApp(
      <ProductsListPage
        filters={DEFAULT_PRODUCT_FILTERS}
        onFiltersChange={vi.fn()}
        onCreate={onCreate}
        onOpen={onOpen}
      />,
      { handler: api(), permissions: ['menu.view', 'menu.manage'] },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Hotdog cổ điển' }));
    expect(onOpen).toHaveBeenCalledWith(CLASSIC.id);
    await userEvent.click(screen.getByRole('button', { name: 'Thêm món' }));
    expect(onCreate).toHaveBeenCalled();
  });
});
