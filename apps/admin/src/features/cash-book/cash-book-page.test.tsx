import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { CashBookPage } from './cash-book-page';

import type { FakeRequest } from '../../test/render-app';

const SAFE = {
  id: '01930000-0000-7000-8000-0000000000a2',
  branchId: '01930000-0000-7000-8000-0000000000b1',
  kind: 'safe',
  name: 'Két chính',
  deviceId: null,
  isActive: true,
  balance: 1_000_000,
};
const RENT = {
  id: '01930000-0000-7000-8000-0000000000c5',
  code: null,
  kind: 'expense',
  name: { vi: 'Tiền điện nước' },
  sortOrder: 0,
  isActive: true,
};
const ENTRY = {
  id: '01930000-0000-7000-8000-0000000000e5',
  cashAccountId: SAFE.id,
  cashSessionId: null,
  kind: 'payment',
  categoryId: RENT.id,
  amount: -300_000,
  voucherId: '01930000-0000-7000-8000-0000000000e9',
  documentCode: 'PC-Q1-0033',
  sourceType: null,
  sourceId: null,
  counterparty: 'EVN',
  note: 'Tiền điện',
  attachmentMediaId: null,
  reversesEntryId: null,
  isReversed: false,
  isOffline: false,
  businessDate: '2026-12-02',
  occurredAt: '2026-12-02T05:00:00.000Z',
  createdBy: null,
  createdByName: 'Lê Hà',
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/cash-accounts') {
    return { status: 200, body: { data: [SAFE] } };
  }
  if (path === '/cash-categories') {
    return { status: 200, body: { data: [RENT] } };
  }
  if (path === '/cash-book') {
    return {
      status: 200,
      body: {
        data: {
          account: SAFE,
          from: '2026-12-02',
          to: '2026-12-02',
          openingBalance: 1_300_000,
          totalIn: 0,
          totalOut: 300_000,
          closingBalance: 1_000_000,
          entries: [ENTRY],
        },
      },
    };
  }
  if (path === `/cash-vouchers/${ENTRY.voucherId}/void`) {
    return { status: 200, body: { data: [] } };
  }
  return { status: 404, body: {} };
}

describe('CashBookPage (CASH-20 → 26)', () => {
  it('shows the book with a running balance and voids a voucher with a reason', async () => {
    const { requests } = renderWithApp(
      <CashBookPage
        filters={{
          tab: 'book',
          accountId: null,
          from: '2026-12-02',
          to: '2026-12-02',
          categoryId: '',
        }}
        onFiltersChange={vi.fn()}
      />,
      { handler: api, permissions: ['cashbook.view', 'cashbook.create', 'cashbook.void'] },
    );
    const table = await screen.findByRole('table', { name: 'Các dòng sổ quỹ' });
    expect((await within(table).findAllByText(/EVN/)).length).toBeGreaterThan(0);
    const user = userEvent.setup();
    // M3-41: the voucher shows its code, not a shortened id.
    expect(within(table).getByText('PC-Q1-0033')).toBeTruthy();
    await user.click(within(table).getByRole('button', { name: 'Huỷ phiếu PC-Q1-0033' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'Nhập nhầm số');
    await user.click(within(dialog).getByRole('button', { name: 'Huỷ phiếu' }));
    expect(await screen.findByText('Đã huỷ phiếu bằng bút toán đảo.')).toBeTruthy();
    const voided = requests.find((request) => request.path.endsWith('/void'));
    expect(voided?.body).toEqual({ reason: 'Nhập nhầm số' });
  });
});
