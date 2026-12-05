import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { OrderDetailPage } from './order-detail-page';
import { OrdersListPage } from './orders-list-page';

import type { FakeRequest } from '../../test/render-app';
import type { Order } from '@fnb/contract';

const ORDER: Order = {
  id: '01930000-0000-7000-8000-0000000000a1',
  branchId: '01930000-0000-7000-8000-0000000000b1',
  deviceId: '01930000-0000-7000-8000-0000000000d1',
  cashSessionId: null,
  invoiceNumber: 'Q1-P01-000041',
  queueNumber: 41,
  queuePrefix: null,
  orderType: 'dine_in',
  status: 'completed',
  paymentStatus: 'partially_refunded',
  businessDate: '2026-12-02',
  occurredAt: '2026-12-02T12:10:00.000Z',
  catalogVersion: 17,
  calcVersion: 1,
  customerName: null,
  customerPhone: null,
  deliveryAddress: null,
  guestCount: null,
  note: null,
  orderDiscount: null,
  orderDiscountReason: null,
  itemsGross: 74_000,
  itemDiscount: 0,
  subtotal: 74_000,
  promotionDiscount: 0,
  orderDiscountAmount: 0,
  serviceCharge: 0,
  surchargeTotal: 0,
  taxTotal: 0,
  taxes: [],
  total: 74_000,
  computedTotal: 74_000,
  paidAmount: 74_000,
  refundedAmount: 29_000,
  tipAmount: 10_000,
  roundingAmount: 0,
  isOffline: false,
  flags: [],
  lines: [],
  surcharges: [],
  createdBy: null,
  createdAt: '2026-12-02T12:10:00.000Z',
  updatedAt: '2026-12-02T12:10:00.000Z',
  paidAt: '2026-12-02T12:12:00.000Z',
  voidedAt: null,
  voidReason: null,
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/orders') {
    const { lines: _lines, surcharges: _surcharges, taxes: _taxes, ...summary } = ORDER;
    return {
      status: 200,
      body: {
        data: [{ ...summary, createdByName: 'Trần Minh', deviceCode: 'Q1-P01' }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      },
    };
  }
  if (path === '/orders/day-summary') {
    return {
      status: 200,
      body: {
        data: {
          businessDate: '2026-12-02',
          paidOrders: 1,
          collected: 45_000,
          inKitchen: 0,
          voided: 0,
          refunded: 1,
        },
      },
    };
  }
  if (path === `/orders/${ORDER.id}`) {
    return { status: 200, body: { data: ORDER } };
  }
  if (path === `/orders/${ORDER.id}/refunds`) {
    return {
      status: 200,
      body: {
        data: [
          {
            id: '01930000-0000-7000-8000-0000000000f1',
            code: 'HT-Q1-0003',
            provisionalCode: 'HT-Q1-P01-0042',
            orderId: ORDER.id,
            cashSessionId: null,
            method: 'cash',
            amount: 29_000,
            isFull: false,
            reason: 'Khách đổi ý',
            returnToStock: false,
            approvedBy: null,
            isOffline: true,
            items: [],
            businessDate: '2026-12-02',
            occurredAt: '2026-12-02T12:30:00.000Z',
            createdBy: null,
          },
        ],
      },
    };
  }
  if (path === `/orders/${ORDER.id}/events`) {
    return {
      status: 200,
      body: {
        data: [
          {
            id: '01930000-0000-7000-8000-0000000000e1',
            type: 'reprinted',
            actorUserId: null,
            actorName: 'Trần Minh',
            approverUserId: null,
            approverName: 'Lê Hà',
            deviceId: null,
            reason: null,
            data: { reprintCount: 1 },
            isOffline: true,
            occurredAt: '2026-12-02T12:20:00.000Z',
          },
        ],
      },
    };
  }
  return { status: 200, body: { data: [] } };
}

describe('Admin orders (M3-27)', () => {
  it('lists the day with its figures and opens an order', async () => {
    const onOpen = vi.fn();
    renderWithApp(
      <OrdersListPage
        filters={{
          page: 1,
          date: '2026-12-02',
          search: '',
          orderType: '',
          paymentStatus: '',
          status: '',
        }}
        onFiltersChange={vi.fn()}
        onOpen={onOpen}
      />,
      { handler: api, permissions: ['order.view'] },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách đơn hàng' });
    expect((await within(table).findAllByText('Trần Minh')).length).toBeGreaterThan(0);
    expect(within(table).getAllByText('Hoàn một phần').length).toBeGreaterThan(0);
    expect(screen.getByText('0 đơn huỷ, 1 đơn có hoàn')).toBeTruthy();
    within(table).getByRole('button', { name: 'Xem đơn Q1-P01-000041' }).click();
    expect(onOpen).toHaveBeenCalledWith(ORDER.id);
  });

  it('shows money, tip and who reprinted with which approver', async () => {
    renderWithApp(<OrderDetailPage orderId={ORDER.id} onBack={vi.fn()} />, {
      handler: api,
      permissions: ['order.view'],
    });
    expect(await screen.findByRole('heading', { name: 'Đơn #041 · Q1-P01-000041' })).toBeTruthy();
    expect(screen.getByText('Tip (ngoài doanh thu)')).toBeTruthy();
    expect(await screen.findByText(/In lại bill: lần 1/)).toBeTruthy();
    expect(screen.getByText(/duyệt bởi Lê Hà/)).toBeTruthy();
    // M3-39, M3-41: refunds made on the POS show with their code and the provisional one.
    expect(await screen.findByText(/HT-Q1-0003/)).toBeTruthy();
    expect(screen.getByText(/số tạm trên máy HT-Q1-P01-0042/)).toBeTruthy();
  });

  it('flags an offline refund above what was left for review (D-62)', async () => {
    renderWithApp(<OrderDetailPage orderId={ORDER.id} onBack={vi.fn()} />, {
      handler: (request) =>
        request.path.split('?')[0] === `/orders/${ORDER.id}`
          ? { status: 200, body: { data: { ...ORDER, flags: ['REFUND_EXCEEDS_PAID'] } } }
          : api(request),
      permissions: ['order.view'],
    });
    expect(await screen.findByText('Cần kiểm tra')).toBeTruthy();
    expect(screen.getByText('Số hoàn lớn hơn số tiền còn lại đã thu của đơn.')).toBeTruthy();
  });

  it('gives a refund back to stock once, after a danger confirmation (M6-09, D-59)', async () => {
    const state = {
      refundId: '01930000-0000-7000-8000-0000000000f1',
      refundCode: 'HT-Q1-0003',
      orderId: ORDER.id,
      isReturned: false,
      returnedAt: null,
      returnedBy: null,
      note: null,
      value: null,
      isAutoReturned: false,
      autoReturnedAt: null,
      autoValue: null,
      autoReturnedItemIds: [],
      canReturn: true,
      hasUnservedItems: true,
      lines: [],
    };
    const { requests } = renderWithApp(<OrderDetailPage orderId={ORDER.id} onBack={vi.fn()} />, {
      handler: (request) => {
        if (request.path.startsWith('/inventory/refund-returns')) {
          return request.method === 'POST'
            ? {
                status: 200,
                body: {
                  data: {
                    ...state,
                    isReturned: true,
                    canReturn: false,
                    returnedAt: '2026-12-02T13:00:00.000Z',
                  },
                },
              }
            : { status: 200, body: { data: [state] } };
        }
        return api(request);
      },
      permissions: ['order.view', 'inventory.adjust'],
    });
    expect(await screen.findByText(/Có món bếp chưa làm xong/)).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Hoàn kho' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hoàn kho lần hoàn HT-Q1-0003?' });
    await user.type(within(dialog).getByLabelText('Ghi chú'), 'Món chưa làm');
    await user.click(within(dialog).getByRole('button', { name: 'Hoàn kho' }));
    expect((await screen.findAllByText('Đã hoàn kho lần hoàn HT-Q1-0003.')).length).toBeGreaterThan(
      0,
    );
    const posted = requests.find((request) => request.method === 'POST');
    expect(posted?.body).toEqual({ refundId: state.refundId, note: 'Món chưa làm' });
  });

  it('shows an automatic return and hides the action without inventory.adjust (D-68)', async () => {
    renderWithApp(<OrderDetailPage orderId={ORDER.id} onBack={vi.fn()} />, {
      handler: (request) =>
        request.path.startsWith('/inventory/refund-returns')
          ? {
              status: 200,
              body: {
                data: [
                  {
                    refundId: '01930000-0000-7000-8000-0000000000f1',
                    refundCode: 'HT-Q1-0003',
                    orderId: ORDER.id,
                    isReturned: false,
                    returnedAt: null,
                    returnedBy: null,
                    note: null,
                    value: null,
                    isAutoReturned: true,
                    autoReturnedAt: '2026-12-02T12:31:00.000Z',
                    autoValue: null,
                    autoReturnedItemIds: [],
                    canReturn: true,
                    hasUnservedItems: true,
                    lines: [],
                  },
                ],
              },
            }
          : api(request),
      permissions: ['order.view'],
    });
    expect(await screen.findByText('Đã tự hoàn kho (món bếp chưa làm)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hoàn kho' })).toBeNull();
  });
});
