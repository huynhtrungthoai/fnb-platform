import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { PaymentMethodsPage } from './payment-methods-page';

import type { FakeRequest } from '../../test/render-app';

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/payment-methods' && request.method === 'GET') {
    return {
      status: 200,
      body: {
        data: ['cash', 'qr', 'bank_transfer', 'card', 'ewallet', 'other'].map((method) => ({
          method,
          isEnabled: method !== 'ewallet',
          cashAccountId: null,
        })),
      },
    };
  }
  if (path === '/payment-methods/card') {
    return {
      status: 200,
      body: { data: { method: 'card', ...(request.body as object) } },
    };
  }
  if (path === '/cash-accounts') {
    return { status: 200, body: { data: [] } };
  }
  return { status: 404, body: {} };
}

describe('PaymentMethodsPage (PAY-01, 02)', () => {
  it('turns a method off at the branch', async () => {
    const { requests } = renderWithApp(<PaymentMethodsPage />, {
      handler: api,
      permissions: ['payment.manage_methods', 'cashbook.view'],
    });
    const user = userEvent.setup();
    const cardSwitch = await screen.findByRole('switch', { name: 'Nhận Thẻ' });
    await user.click(cardSwitch);
    await waitFor(() => {
      expect(requests.find((request) => request.method === 'PUT')?.body).toEqual({
        isEnabled: false,
        cashAccountId: null,
      });
    });
  });
});
