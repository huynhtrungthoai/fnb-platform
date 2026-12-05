import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { MenuImportDialog } from './menu-import-dialog';

import type { FakeRequest } from '../../test/render-app';

const preview = (mode: string, errorCount: number) => ({
  mode,
  isApplied: mode === 'apply' && errorCount === 0,
  rows: [
    { row: 2, key: 'HD01', name: 'Hotdog phô mai', action: 'update', variantCount: 0, issues: [] },
    { row: 3, key: 'TS01', name: 'Trà sữa', action: 'create', variantCount: 2, issues: [] },
    ...(errorCount > 0
      ? [
          {
            row: 5,
            key: 'X1',
            name: 'Món lạ',
            action: 'error',
            variantCount: 0,
            issues: [{ column: 'kind', rule: 'invalid' }],
          },
        ]
      : []),
  ],
  createCount: 1,
  updateCount: 1,
  errorCount,
  newCategories: ['Đồ uống'],
});

function handlerWith(errorCount: number) {
  return (request: FakeRequest) => {
    if (request.path.startsWith('/menu/import')) {
      const mode = request.path.includes('mode=apply') ? 'apply' : 'preview';
      return { status: 201, body: { data: preview(mode, errorCount) } };
    }
    return { status: 404, body: {} };
  };
}

describe('MenuImportDialog (M2-14)', () => {
  it('previews the workbook, then imports it', async () => {
    const onClose = vi.fn();
    const { requests } = renderWithApp(<MenuImportDialog open onClose={onClose} />, {
      handler: handlerWith(0),
      permissions: ['menu.import_export'],
    });
    const dialog = screen.getByRole('dialog');
    const apply = within(dialog).getByRole('button', { name: 'Nhập vào thực đơn' });
    expect(apply.hasAttribute('disabled')).toBe(true);
    await userEvent.upload(
      within(dialog).getByLabelText('Chọn file Excel'),
      new File(['x'], 'menu.xlsx'),
    );
    expect(await within(dialog).findByText('Sẽ tạo nhóm món mới: Đồ uống')).toBeTruthy();
    expect(within(dialog).getByText('Thêm mới')).toBeTruthy();
    expect(requests[0]?.path).toBe('/menu/import?mode=preview');
    expect(requests[0]?.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    await userEvent.click(apply);
    expect(await screen.findByText('Đã nhập: thêm 1 món, cập nhật 1 món.')).toBeTruthy();
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the import closed while a product has an error', async () => {
    renderWithApp(<MenuImportDialog open onClose={vi.fn()} />, {
      handler: handlerWith(1),
      permissions: ['menu.import_export'],
      locale: 'en',
    });
    const dialog = screen.getByRole('dialog');
    await userEvent.upload(
      within(dialog).getByLabelText('Choose an Excel file'),
      new File(['x'], 'menu.xlsx'),
    );
    expect(
      await within(dialog).findByText('Kind (standard, open_price, addon): not valid'),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: 'Import into the menu' }).hasAttribute('disabled'),
    ).toBe(true);
  });
});
