import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { errorBody, renderWithApp } from '../../test/render-app';
import { CategoriesPage } from './categories-page';

import type { FakeRequest } from '../../test/render-app';
import type { Category } from '@fnb/contract';

const base: Omit<Category, 'id' | 'name' | 'sortOrder'> = {
  parentId: null,
  imageMediaId: null,
  color: null,
  showOnPos: true,
  showOnline: true,
  productCount: 0,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const HOTDOG: Category = {
  ...base,
  id: '01930000-0000-7000-8000-0000000000c1',
  name: { vi: 'Hotdog', en: 'Hotdogs' },
  color: 'red',
  sortOrder: 0,
  productCount: 8,
};
const DRINKS: Category = {
  ...base,
  id: '01930000-0000-7000-8000-0000000000c2',
  name: { vi: 'Đồ uống', en: 'Drinks' },
  color: 'blue',
  sortOrder: 1,
};
const TEA: Category = {
  ...base,
  id: '01930000-0000-7000-8000-0000000000c3',
  name: { vi: 'Trà' },
  parentId: DRINKS.id,
  sortOrder: 0,
  showOnline: false,
};

function api(rows: Category[]) {
  return (request: FakeRequest) => {
    if (request.method === 'GET' && request.path === '/categories') {
      return { status: 200, body: { data: rows } };
    }
    if (request.method === 'POST' && request.path === '/categories') {
      return {
        status: 201,
        body: {
          data: {
            ...base,
            ...(request.body as object),
            id: '01930000-0000-7000-8000-0000000000c9',
            sortOrder: 2,
          },
        },
      };
    }
    if (request.method === 'DELETE') {
      return { status: 409, body: errorBody('CATEGORY_NOT_EMPTY') };
    }
    return { status: 404, body: errorBody('NOT_FOUND') };
  };
}

const MANAGE = ['menu.view', 'menu.manage'] as const;

describe('CategoriesPage', () => {
  it('lists top-level categories with their sub-categories, colours and visibility', async () => {
    renderWithApp(<CategoriesPage selection={null} onSelectionChange={vi.fn()} />, {
      handler: api([HOTDOG, DRINKS, TEA]),
      permissions: MANAGE,
    });
    const list = await screen.findByRole('list', { name: 'Danh sách nhóm món' });
    expect(within(list).getByText('Hotdog')).toBeTruthy();
    expect(within(list).getByText('Đỏ')).toBeTruthy();
    const children = screen.getByRole('list', { name: 'Nhóm con của Đồ uống' });
    expect(within(children).getByText('Trà')).toBeTruthy();
    expect(within(children).getByText('Chỉ trên POS')).toBeTruthy();
    expect(screen.getByText(/2 nhóm, 1 nhóm con/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kéo để đổi vị trí của Hotdog' })).toBeTruthy();
  });

  it('creates a category from the side panel', async () => {
    const onSelectionChange = vi.fn();
    const { requests } = renderWithApp(
      <CategoriesPage selection="new" onSelectionChange={onSelectionChange} />,
      { handler: api([HOTDOG]), permissions: MANAGE },
    );
    const panel = await screen.findByRole('form', { name: 'Thêm nhóm' });
    await userEvent.type(within(panel).getByLabelText('Tên nhóm (VI)'), 'Burger');
    await userEvent.click(within(panel).getByRole('radio', { name: 'Cam' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Thêm nhóm' }));

    expect(await screen.findByText('Đã thêm nhóm Burger.')).toBeTruthy();
    const post = requests.find((request) => request.method === 'POST');
    expect(post?.body).toEqual({
      name: { vi: 'Burger' },
      color: 'orange',
      parentId: null,
      showOnPos: true,
      showOnline: true,
      imageMediaId: null,
    });
    expect(onSelectionChange).toHaveBeenCalledWith('01930000-0000-7000-8000-0000000000c9');
  });

  it('asks before deleting and shows why the API refused', async () => {
    renderWithApp(<CategoriesPage selection={HOTDOG.id} onSelectionChange={vi.fn()} />, {
      handler: api([HOTDOG]),
      permissions: MANAGE,
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Xoá nhóm' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xoá nhóm Hotdog?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Xoá nhóm' }));
    expect(await screen.findByText(/còn món hoặc nhóm con/)).toBeTruthy();
  });

  it('is read-only without menu.manage', async () => {
    renderWithApp(<CategoriesPage selection={HOTDOG.id} onSelectionChange={vi.fn()} />, {
      handler: api([HOTDOG]),
      permissions: ['menu.view'],
      locale: 'en',
    });
    expect(await screen.findByText('Hotdog')).toBeTruthy();
    expect(screen.getByText(/View only/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add category' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Drag to move/ })).toBeNull();
    expect(screen.queryByRole('form')).toBeNull();
  });
});
