import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { setSelectedBranchId } from '../../lib/branch-store';
import { IDS, makeMe, makeMeBranch } from '../../test/fixtures';
import { errorBody, renderWithApp } from '../../test/render-app';
import { BranchPricesPage } from './branch-prices-page';

import type { FakeRequest } from '../../test/render-app';
import type { BranchMenu, PermissionCode, Product } from '@fnb/contract';

const CLASSIC: Product = {
  id: '01930000-0000-7000-8000-0000000000d1',
  categoryId: '01930000-0000-7000-8000-0000000000c1',
  sku: 'HD-001',
  name: { vi: 'Hotdog cổ điển' },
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
  atBranch: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const Q1_MENU: BranchMenu = { branchId: IDS.branchQ1, products: [], variants: [], modifiers: [] };
const Q3_MENU: BranchMenu = {
  branchId: IDS.branchQ3,
  products: [{ productId: CLASSIC.id, isEnabled: true, price: 42_000, soldOut: null }],
  variants: [],
  modifiers: [],
};

function api(permissions: PermissionCode[]) {
  const me = makeMe({
    branches: [
      makeMeBranch({ id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' }, permissions),
      makeMeBranch({ id: IDS.branchQ3, code: 'Q3', name: 'Quận 3' }, ['menu.view']),
    ],
  });
  return (request: FakeRequest) => {
    const { method, path } = request;
    if (path === '/auth/me') {
      return { status: 200, body: { data: me } };
    }
    if (path === '/categories' || path === '/modifier-groups') {
      return { status: 200, body: { data: [] } };
    }
    if (path.startsWith('/products?')) {
      return {
        status: 200,
        body: { data: [CLASSIC], meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 } },
      };
    }
    if (method === 'GET' && path === `/branches/${IDS.branchQ1}/menu`) {
      return { status: 200, body: { data: Q1_MENU } };
    }
    if (method === 'GET' && path === `/branches/${IDS.branchQ3}/menu`) {
      return { status: 200, body: { data: Q3_MENU } };
    }
    if (method === 'PATCH' || method === 'POST') {
      return { status: 200, body: { data: Q1_MENU } };
    }
    return { status: 404, body: errorBody('NOT_FOUND') };
  };
}

describe('BranchPricesPage', () => {
  it('saves the edited prices and switches of the working branch together', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const { requests } = renderWithApp(<BranchPricesPage />, {
      handler: api(['menu.view', 'menu.price', 'menu.availability']),
      permissions: ['menu.view', 'menu.price', 'menu.availability'],
    });
    const table = await screen.findByRole('table', { name: 'Món và biến thể' });
    // The other branch is read-only, with its own price.
    expect(await within(table).findByText(/42\.000/)).toBeTruthy();
    await userEvent.type(
      within(table).getByRole('textbox', { name: 'Giá Hotdog cổ điển ở Quận 1' }),
      '39000',
    );
    await userEvent.click(
      within(table).getByRole('switch', { name: 'Bán Hotdog cổ điển ở Quận 1' }),
    );
    expect(screen.getByText(/1 thay đổi chưa lưu ở Quận 1/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Lưu giá Quận 1' }));
    await waitFor(() => {
      expect(requests.find((request) => request.method === 'PATCH')?.body).toEqual({
        products: [{ productId: CLASSIC.id, price: 39_000, isEnabled: false }],
        variants: [],
        modifiers: [],
      });
    });
    expect(await screen.findByText('Đã lưu giá Quận 1.')).toBeTruthy();
  });

  it('marks a product sold out until the next business day', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const { requests } = renderWithApp(<BranchPricesPage />, {
      handler: api(['menu.view', 'menu.availability']),
      permissions: ['menu.view', 'menu.availability'],
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Báo tạm hết Hotdog cổ điển' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Đến ngày kinh doanh sau' }));
    await waitFor(() => {
      const post = requests.find((request) => request.path.endsWith('/sold-out'));
      expect(post?.body).toEqual({
        productIds: [CLASSIC.id],
        modifierIds: [],
        until: 'next_business_day',
      });
    });
    // Without menu.price nothing is editable or savable.
    expect(screen.queryByRole('textbox', { name: /Giá Hotdog/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu giá Quận 1' })).toBeNull();
  });
});
