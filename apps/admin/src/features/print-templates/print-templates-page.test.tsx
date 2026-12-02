import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { DEFAULT_RECEIPT_TEMPLATE_SETTINGS } from '@fnb/contract';

import { renderWithApp } from '../../test/render-app';
import { PrintTemplatesPage } from './print-templates-page';

import type { FakeRequest } from '../../test/render-app';

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/print-templates/receipt') {
    const template = request.method === 'PUT' ? request.body : DEFAULT_RECEIPT_TEMPLATE_SETTINGS;
    return {
      status: 200,
      body: {
        data: {
          branchId: '01930000-0000-7000-8000-0000000000b1',
          type: 'receipt',
          template,
          updatedAt: request.method === 'PUT' ? '2026-12-02T00:00:00.000Z' : null,
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('PrintTemplatesPage (PRINT-21 → 23)', () => {
  it('previews the wifi line on both papers and saves the template', async () => {
    const { requests } = renderWithApp(<PrintTemplatesPage />, {
      handler: api,
      permissions: ['printer.manage'],
    });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Thông tin wifi'), 'QuanNgon 123');
    const k57 = screen.getByRole('figure', { name: /K57/ });
    expect(k57.textContent).toMatch(/QuanNgon 123/);
    expect(screen.getByRole('figure', { name: /K80/ }).textContent).toMatch(/QuanNgon 123/);
    await user.click(screen.getByRole('switch', { name: /Lời chào cuối bill/ }));
    await user.click(screen.getByRole('button', { name: 'Lưu mẫu' }));
    await waitFor(() => {
      expect(requests.find((request) => request.method === 'PUT')?.body).toMatchObject({
        wifi: 'QuanNgon 123',
        blocks: { greeting: false },
      });
    });
    // The toast can show twice while the previous one animates out under load.
    expect((await within(document.body).findAllByText(/Đã lưu mẫu in/)).length).toBeGreaterThan(0);
  });
});
