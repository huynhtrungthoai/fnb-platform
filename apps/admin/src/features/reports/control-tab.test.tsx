import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { ControlTab } from './control-tab';
import { FILTERS, person, Q1 } from './report-test-data';

import type { FakeRequest } from '../../test/render-app';

const ORDER = '01930000-0000-7000-8000-000000000601';

function api(request: FakeRequest) {
  if (request.path.startsWith('/reports/control')) {
    return {
      status: 200,
      body: {
        data: {
          from: '2026-12-01',
          to: '2026-12-03',
          branches: [Q1],
          totals: {
            discount: 38_000,
            voided: 147_000,
            voidedAfterKitchen: 147_000,
            refund: 45_000,
            cashDifference: -50_000,
            cashShortage: -50_000,
            flaggedCount: 2,
          },
          discounts: [
            {
              orderId: ORDER,
              invoiceNumber: 'Q1-P01-000123',
              branch: Q1,
              occurredAt: '2026-12-02T11:12:00.000Z',
              target: 'order',
              itemName: null,
              amount: 38_000,
              actor: person('Đỗ Khoa', 1),
              approver: person('Võ Ngọc', 2),
              reason: 'Khách quen',
              isOffline: true,
            },
          ],
          voids: [
            {
              orderId: ORDER,
              invoiceNumber: 'Q1-P01-000124',
              branch: Q1,
              occurredAt: '2026-12-02T12:40:00.000Z',
              target: 'item',
              itemName: { vi: 'Hotdog cay' },
              quantity: 3,
              amount: 147_000,
              isAfterKitchen: true,
              actor: person('Đỗ Khoa', 1),
              approver: null,
              reason: 'Làm sai món',
              isOffline: false,
            },
          ],
          refunds: [
            {
              refundId: '01930000-0000-7000-8000-000000000701',
              code: 'HT-Q1-0004',
              orderId: ORDER,
              invoiceNumber: 'Q1-P01-000125',
              branch: Q1,
              occurredAt: '2026-12-02T07:05:00.000Z',
              amount: 45_000,
              isFull: false,
              actor: person('Phạm Quân', 3),
              approver: null,
              reason: 'Món không đạt',
              isOffline: true,
              flags: ['REFUND_EXCEEDS_PAID'],
            },
          ],
          cashDifferences: [
            {
              sessionId: '01930000-0000-7000-8000-000000000401',
              code: 'CA-Q1-0012',
              branch: Q1,
              businessDate: '2026-12-02',
              openedBy: person('Võ Ngọc', 2),
              closedBy: person('Võ Ngọc', 2),
              closedAt: '2026-12-02T14:58:00.000Z',
              expected: 1_370_000,
              counted: 1_320_000,
              difference: -50_000,
              approvedBy: person('Lê Hà', 4),
              note: 'Đếm thiếu',
            },
          ],
          flagged: [
            {
              source: 'refund',
              id: '01930000-0000-7000-8000-000000000701',
              label: 'HT-Q1-0004',
              orderId: ORDER,
              branch: Q1,
              occurredAt: '2026-12-02T07:05:00.000Z',
              actor: person('Phạm Quân', 3),
              amount: 45_000,
              computedAmount: null,
              flags: ['REFUND_EXCEEDS_PAID'],
            },
            {
              source: 'command',
              id: '01930000-0000-7000-8000-000000000801',
              label: 'cash_session.movement',
              orderId: null,
              branch: Q1,
              occurredAt: '2026-12-02T08:00:00.000Z',
              actor: person('Phạm Quân', 3),
              amount: null,
              computedAmount: null,
              flags: ['OFFLINE_PERMISSION_VIOLATION'],
            },
          ],
        },
      },
    };
  }
  return { status: 404, body: {} };
}

describe('ControlTab (M7-05)', () => {
  it('lists discounts with offline approvals, voids after the kitchen, refunds, cash and flags', async () => {
    const onOpenOrder = vi.fn();
    renderWithApp(<ControlTab filters={FILTERS} onOpenOrder={onOpenOrder} />, {
      handler: api,
      permissions: ['report.control'],
    });
    const discounts = await screen.findByRole('table', { name: 'Giảm giá' });
    expect(await within(discounts).findByText('Duyệt ngoại tuyến')).toBeTruthy();
    await userEvent.click(within(discounts).getByRole('button', { name: 'Q1-P01-000123' }));
    expect(onOpenOrder).toHaveBeenCalledWith(ORDER);

    await userEvent.click(screen.getByRole('tab', { name: 'Huỷ món, huỷ đơn' }));
    const voids = screen.getByRole('table', { name: 'Huỷ món, huỷ đơn' });
    expect(within(voids).getByText('Sau khi gửi bếp')).toBeTruthy();
    expect(within(voids).getByText('Hotdog cay × 3')).toBeTruthy();

    await userEvent.click(screen.getByRole('tab', { name: 'Chênh lệch quỹ' }));
    expect(
      within(screen.getByRole('table', { name: 'Chênh lệch quỹ' })).getByText('Đếm thiếu'),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('tab', { name: 'Cần xem lại (2)' }));
    const flagged = screen.getByRole('table', { name: 'Cần xem lại (2)' });
    expect(within(flagged).getByText('Lần hoàn bị gắn cờ')).toBeTruthy();
    expect(within(flagged).getByText('Nộp, rút tiền')).toBeTruthy();
  });
});
