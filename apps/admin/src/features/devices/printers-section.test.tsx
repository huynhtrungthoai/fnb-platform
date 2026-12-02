import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { PrintersSection } from './printers-section';

import type { FakeRequest } from '../../test/render-app';

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/printers' && request.method === 'GET') {
    return { status: 200, body: { data: [] } };
  }
  if (path === '/printers' && request.method === 'POST') {
    return {
      status: 201,
      body: {
        data: {
          id: '01930000-0000-7000-8000-0000000000f9',
          branchId: '01930000-0000-7000-8000-0000000000b1',
          isActive: true,
          updatedAt: '2026-12-02T00:00:00.000Z',
          ...(request.body as object),
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('PrintersSection (PRINT-12)', () => {
  it('needs the address of a LAN printer, then declares it', async () => {
    const { requests } = renderWithApp(<PrintersSection />, {
      handler: api,
      permissions: ['printer.manage'],
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Khai báo máy in' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Tên máy in'), 'Máy quầy');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(within(dialog).getByText(/Nhập địa chỉ dạng/)).toBeTruthy();
    await user.type(within(dialog).getByLabelText('Địa chỉ IP và cổng'), '192.168.1.50');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu máy in Máy quầy.')).toBeTruthy();
    expect(requests.find((request) => request.method === 'POST')?.body).toMatchObject({
      name: 'Máy quầy',
      connection: 'lan',
      address: '192.168.1.50',
      paper: 'k80',
    });
  });
});
