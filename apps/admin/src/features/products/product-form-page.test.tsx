import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { errorBody, renderWithApp } from '../../test/render-app';
import { ProductFormPage } from './product-form-page';

import type { FakeRequest } from '../../test/render-app';
import type { Category, ModifierGroup, Product } from '@fnb/contract';

const CATEGORY: Category = {
  id: '01930000-0000-7000-8000-0000000000c1',
  parentId: null,
  name: { vi: 'Hotdog' },
  imageMediaId: null,
  color: 'red',
  sortOrder: 0,
  showOnPos: true,
  showOnline: true,
  productCount: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const SAUCE: ModifierGroup = {
  id: '01930000-0000-7000-8000-0000000000e1',
  name: { vi: 'Chọn sốt' },
  minSelect: 1,
  maxSelect: 1,
  maxRepeat: 1,
  isRequired: true,
  modifiers: [
    {
      id: '01930000-0000-7000-8000-0000000000f1',
      name: { vi: 'Cay' },
      priceDelta: 0,
      isDefault: true,
      sortOrder: 0,
    },
    {
      id: '01930000-0000-7000-8000-0000000000f2',
      name: { vi: 'Mayo' },
      priceDelta: 0,
      isDefault: false,
      sortOrder: 1,
    },
  ],
  usedByCount: 0,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const PRODUCT: Product = {
  id: '01930000-0000-7000-8000-0000000000d1',
  categoryId: CATEGORY.id,
  sku: 'HD-002',
  name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
  description: null,
  imageMediaId: null,
  kind: 'standard',
  price: null,
  unit: null,
  taxRatePercent: null,
  isActive: true,
  sortOrder: 0,
  variants: [
    {
      id: '01930000-0000-7000-8000-0000000000a1',
      name: { vi: 'Size M' },
      sku: null,
      price: 45_000,
      isDefault: true,
      sortOrder: 0,
    },
    {
      id: '01930000-0000-7000-8000-0000000000a2',
      name: { vi: 'Size L' },
      sku: null,
      price: 55_000,
      isDefault: false,
      sortOrder: 1,
    },
  ],
  modifierGroupIds: [SAUCE.id],
  atBranch: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function api(saved: Product = PRODUCT) {
  return (request: FakeRequest) => {
    const { method, path } = request;
    if (path === '/categories') {
      return { status: 200, body: { data: [CATEGORY] } };
    }
    if (path === '/modifier-groups') {
      return { status: 200, body: { data: [SAUCE] } };
    }
    if (method === 'GET' && path === `/products/${PRODUCT.id}`) {
      return { status: 200, body: { data: PRODUCT } };
    }
    if (method === 'POST' || method === 'PATCH') {
      return { status: method === 'POST' ? 201 : 200, body: { data: saved } };
    }
    if (method === 'PUT') {
      return { status: 200, body: { data: { ...saved, modifierGroupIds: [SAUCE.id] } } };
    }
    return { status: 404, body: errorBody('NOT_FOUND') };
  };
}

describe('ProductFormPage', () => {
  it('creates a single-price product with an option group', async () => {
    const onDone = vi.fn();
    const created: Product = { ...PRODUCT, variants: [], modifierGroupIds: [], price: 35_000 };
    const { requests } = renderWithApp(<ProductFormPage productId={null} onDone={onDone} />, {
      handler: api(created),
      permissions: ['menu.view', 'menu.manage'],
    });
    await userEvent.type(await screen.findByRole('textbox', { name: 'Tên món (VI)' }), 'Hotdog');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu món' }));
    // Category and price are required.
    expect(await screen.findAllByText('Bắt buộc nhập')).toHaveLength(2);

    await userEvent.click(screen.getByRole('combobox', { name: 'Nhóm món' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Hotdog' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Giá bán' }), '35000');
    await userEvent.type(screen.getByRole('textbox', { name: 'Mã món' }), 'hd-001');
    await userEvent.click(screen.getByRole('button', { name: 'Gán nhóm tuỳ chọn' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Chọn sốt/ }));
    expect(screen.getByText('Bắt buộc · chọn 1 · 2 tuỳ chọn')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Lưu món' }));

    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    const post = requests.find((request) => request.method === 'POST');
    expect(post?.body).toMatchObject({
      categoryId: CATEGORY.id,
      sku: 'HD-001',
      name: { vi: 'Hotdog' },
      kind: 'standard',
      price: 35_000,
      taxRatePercent: null,
      variants: [],
    });
    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.path).toBe(`/products/${PRODUCT.id}/modifier-groups`);
    expect(put?.body).toEqual({ groupIds: [SAUCE.id] });
  });

  it('edits variants and keeps one default', async () => {
    const { requests } = renderWithApp(
      <ProductFormPage productId={PRODUCT.id} onDone={vi.fn()} />,
      {
        handler: api(),
        permissions: ['menu.view', 'menu.manage'],
        locale: 'en',
      },
    );
    expect(await screen.findByRole('heading', { name: 'Edit product' })).toBeTruthy();
    // With variants, the shared price is set per variant.
    expect(screen.getByRole('textbox', { name: 'Price' }).hasAttribute('disabled')).toBe(true);
    const defaults = screen.getAllByRole('checkbox', { name: 'Default' });
    await userEvent.click(defaults[1] ?? document.body);
    await userEvent.click(screen.getByRole('button', { name: 'Remove group Chọn sốt' }));
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save product' }));

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PATCH')).toBe(true);
    });
    const patch = requests.find((request) => request.method === 'PATCH');
    expect(patch?.body).toMatchObject({
      price: null,
      variants: [
        { id: PRODUCT.variants[0]?.id, isDefault: false, price: 45_000 },
        { id: PRODUCT.variants[1]?.id, isDefault: true, price: 55_000 },
      ],
    });
    await waitFor(() => {
      expect(requests.find((request) => request.method === 'PUT')?.body).toEqual({ groupIds: [] });
    });
  });

  it('shows the form read-only without the menu permission', async () => {
    renderWithApp(<ProductFormPage productId={PRODUCT.id} onDone={vi.fn()} />, {
      handler: api(),
      permissions: ['menu.view'],
    });
    const name = await screen.findByRole('textbox', { name: 'Tên món (VI)' });
    expect(name.hasAttribute('disabled') || name.closest('fieldset')?.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Lưu món' })).toBeNull();
    expect(within(screen.getByRole('form')).getByText(/chỉ xem được/)).toBeTruthy();
  });
});
