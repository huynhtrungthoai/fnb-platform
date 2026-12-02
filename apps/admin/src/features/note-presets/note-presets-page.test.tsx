import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { NotePresetsPage } from './note-presets-page';

import type { FakeRequest } from '../../test/render-app';
import type { NotePreset } from '@fnb/contract';

const SPICY: NotePreset = {
  id: '01930000-0000-7000-8000-0000000000e1',
  name: { vi: 'Ít cay', en: 'Less spicy' },
  sortOrder: 0,
  isActive: true,
  updatedAt: '2026-12-02T00:00:00.000Z',
};
const ONION: NotePreset = {
  id: '01930000-0000-7000-8000-0000000000e2',
  name: { vi: 'Không hành' },
  sortOrder: 1,
  isActive: false,
  updatedAt: '2026-12-02T00:00:00.000Z',
};

function api(request: FakeRequest) {
  if (request.method === 'GET' && request.path === '/note-presets') {
    return { status: 200, body: { data: [SPICY, ONION] } };
  }
  if (request.method === 'POST' && request.path === '/note-presets') {
    return {
      status: 201,
      body: {
        data: {
          ...SPICY,
          ...(request.body as object),
          id: '01930000-0000-7000-8000-0000000000e3',
          sortOrder: 2,
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('NotePresetsPage (D-55)', () => {
  it('lists the presets with their state and adds one', async () => {
    const { requests } = renderWithApp(<NotePresetsPage />, {
      handler: api,
      permissions: ['menu.view', 'menu.manage'],
    });
    const list = await screen.findByRole('list', { name: 'Danh sách ghi chú mẫu' });
    expect(within(list).getByText('Ít cay')).toBeTruthy();
    expect(within(list).getByText('Đang ẩn')).toBeTruthy();
    expect(within(list).getByText('Chưa có tên tiếng Anh')).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm ghi chú' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm ghi chú mẫu' });
    await user.type(within(dialog).getAllByRole('textbox')[0] ?? document.body, 'Ít ngọt');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Đã thêm ghi chú/)).toBeTruthy();
    const post = requests.find((request) => request.method === 'POST');
    expect(post?.body).toMatchObject({ name: { vi: 'Ít ngọt' }, isActive: true });
  });

  it('only shows the list without menu.manage', async () => {
    renderWithApp(<NotePresetsPage />, { handler: api, permissions: ['menu.view'] });
    await screen.findByRole('list', { name: 'Danh sách ghi chú mẫu' });
    expect(screen.queryByRole('button', { name: 'Thêm ghi chú' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sửa Ít cay' })).toBeNull();
  });
});
