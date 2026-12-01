import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { errorBody, renderWithApp } from '../../test/render-app';
import { ModifierGroupsPage } from './modifier-groups-page';

import type { FakeRequest } from '../../test/render-app';
import type { ModifierGroup, ModifierGroupDetail } from '@fnb/contract';

const TOPPING: ModifierGroup = {
  id: '01930000-0000-7000-8000-0000000000e2',
  name: { vi: 'Thêm topping', en: 'Extra toppings' },
  minSelect: 0,
  maxSelect: 3,
  maxRepeat: 2,
  isRequired: false,
  modifiers: [
    {
      id: '01930000-0000-7000-8000-0000000000f1',
      name: { vi: 'Thêm phô mai', en: 'Extra cheese' },
      priceDelta: 10_000,
      isDefault: false,
      sortOrder: 0,
    },
  ],
  usedByCount: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const SAUCE: ModifierGroup = {
  ...TOPPING,
  id: '01930000-0000-7000-8000-0000000000e1',
  name: { vi: 'Chọn sốt' },
  minSelect: 1,
  maxSelect: 1,
  maxRepeat: 1,
  isRequired: true,
  usedByCount: 0,
};
const DETAIL: ModifierGroupDetail = {
  ...TOPPING,
  usedBy: [{ id: '01930000-0000-7000-8000-0000000000d1', name: { vi: 'Hotdog phô mai' } }],
};

function api() {
  return (request: FakeRequest) => {
    const { method, path } = request;
    if (method === 'GET' && path === '/modifier-groups') {
      return { status: 200, body: { data: [SAUCE, TOPPING] } };
    }
    if (method === 'GET' && path === `/modifier-groups/${TOPPING.id}`) {
      return { status: 200, body: { data: DETAIL } };
    }
    if (method === 'POST') {
      return {
        status: 201,
        body: { data: { ...SAUCE, id: '01930000-0000-7000-8000-0000000000e9', usedBy: [] } },
      };
    }
    if (method === 'PATCH') {
      return { status: 200, body: { data: DETAIL } };
    }
    if (method === 'DELETE') {
      return { status: 409, body: errorBody('MODIFIER_GROUP_IN_USE') };
    }
    return { status: 404, body: errorBody('NOT_FOUND') };
  };
}

describe('ModifierGroupsPage', () => {
  it('lists groups with their rule and finds them without accents', async () => {
    renderWithApp(
      <ModifierGroupsPage selection={null} onSelectionChange={vi.fn()} onOpenProduct={vi.fn()} />,
      { handler: api(), permissions: ['menu.view', 'menu.manage'] },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách nhóm tuỳ chọn' });
    expect(await within(table).findByText('Bắt buộc · chọn 1')).toBeTruthy();
    expect(within(table).getByText('Không bắt buộc · tối đa 3')).toBeTruthy();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Tìm nhóm tuỳ chọn' }), 'them top');
    await waitFor(() => {
      expect(within(table).queryByText('Chọn sốt')).toBeNull();
    });
    expect(within(table).getByText('Thêm topping')).toBeTruthy();
  });

  it('creates a group with checked rules', async () => {
    const onSelectionChange = vi.fn();
    const { requests } = renderWithApp(
      <ModifierGroupsPage
        selection="new"
        onSelectionChange={onSelectionChange}
        onOpenProduct={vi.fn()}
      />,
      { handler: api(), permissions: ['menu.view', 'menu.manage'] },
    );
    const panel = await screen.findByRole('form', { name: 'Thêm nhóm tuỳ chọn' });
    await userEvent.type(within(panel).getByRole('textbox', { name: 'Tên nhóm (VI)' }), 'Chọn sốt');
    await userEvent.click(within(panel).getByRole('button', { name: 'Lưu nhóm tuỳ chọn' }));
    expect(await within(panel).findByText('Thêm ít nhất một tuỳ chọn.')).toBeTruthy();

    await userEvent.click(within(panel).getByRole('button', { name: 'Thêm tuỳ chọn' }));
    await userEvent.type(within(panel).getByRole('textbox', { name: 'Tuỳ chọn (VI)' }), 'Sốt cay');
    await userEvent.click(within(panel).getByRole('switch', { name: 'Bắt buộc chọn' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Lưu nhóm tuỳ chọn' }));
    await waitFor(() => {
      expect(onSelectionChange).toHaveBeenCalledWith('01930000-0000-7000-8000-0000000000e9');
    });
    expect(requests.find((request) => request.method === 'POST')?.body).toEqual({
      name: { vi: 'Chọn sốt' },
      minSelect: 1,
      maxSelect: 1,
      maxRepeat: 1,
      modifiers: [{ name: { vi: 'Sốt cay' }, priceDelta: 0, isDefault: false }],
    });
  });

  it('shows where a group is used and why it cannot be deleted', async () => {
    const onOpenProduct = vi.fn();
    const { requests } = renderWithApp(
      <ModifierGroupsPage
        selection={TOPPING.id}
        onSelectionChange={vi.fn()}
        onOpenProduct={onOpenProduct}
      />,
      { handler: api(), permissions: ['menu.view', 'menu.manage'], locale: 'en' },
    );
    const panel = await screen.findByRole('form', { name: 'Extra toppings' });
    expect(
      within(panel)
        .getByRole('switch', { name: /several times/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    await userEvent.click(await within(panel).findByRole('button', { name: 'Hotdog phô mai' }));
    expect(onOpenProduct).toHaveBeenCalledWith(DETAIL.usedBy[0]?.id);

    await userEvent.click(within(panel).getByRole('button', { name: 'Delete group' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete group Extra toppings?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete group' }));
    expect(await screen.findByText(/still offered by products/)).toBeTruthy();
    expect(requests.some((request) => request.method === 'DELETE')).toBe(true);
  });

  it('opens a group read-only without menu.manage', async () => {
    renderWithApp(
      <ModifierGroupsPage
        selection={TOPPING.id}
        onSelectionChange={vi.fn()}
        onOpenProduct={vi.fn()}
      />,
      { handler: api(), permissions: ['menu.view'] },
    );
    const panel = await screen.findByRole('form', { name: 'Thêm topping' });
    expect(within(panel).queryByRole('button', { name: 'Lưu nhóm tuỳ chọn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thêm nhóm tuỳ chọn' })).toBeNull();
  });
});
