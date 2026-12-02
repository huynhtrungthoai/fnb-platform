import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { OrderReasonsPage } from './order-reasons-page';

import type { FakeRequest } from '../../test/render-app';

const REASON = {
  id: '01930000-0000-7000-8000-0000000000d7',
  branchId: null,
  kind: 'void',
  name: { vi: 'Khách đổi ý', en: 'Customer changed their mind' },
  sortOrder: 0,
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/order-reasons' && request.method === 'GET') {
    return { status: 200, body: { data: [REASON] } };
  }
  if (path === '/order-reasons' && request.method === 'POST') {
    return {
      status: 201,
      body: { data: { ...REASON, ...(request.body as object), id: REASON.id } },
    };
  }
  return { status: 404, body: {} };
}

describe('OrderReasonsPage (POS-24)', () => {
  it('lists the reasons of a kind and adds one for every branch', async () => {
    const { requests } = renderWithApp(<OrderReasonsPage />, {
      handler: api,
      permissions: ['order.view', 'order.manage_reasons'],
    });
    expect(await screen.findByText('Khách đổi ý')).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm lý do' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getAllByRole('textbox')[0] ?? document.body, 'Làm đổ');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu lý do.')).toBeTruthy();
    expect(requests.find((request) => request.method === 'POST')?.body).toMatchObject({
      kind: 'void',
      name: { vi: 'Làm đổ' },
      branchId: null,
    });
  });

  it('only lists without order.manage_reasons', async () => {
    renderWithApp(<OrderReasonsPage />, { handler: api, permissions: ['order.view'] });
    expect(await screen.findByText('Khách đổi ý')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thêm lý do' })).toBeNull();
  });
});
