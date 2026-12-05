import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { GoodsReceiptPage } from './goods-receipt-page';
import { StockDocumentsPage } from './stock-documents-page';

import type { FakeRequest } from '../../test/render-app';

const BUN = {
  id: '01930000-0000-7000-8000-000000000201',
  code: 'NL-002',
  name: { vi: 'Bánh mì hotdog' },
  groupId: null,
  baseUnit: { vi: 'cái' },
  minStock: 0,
  note: null,
  isActive: true,
  units: [
    { id: '01930000-0000-7000-8000-000000000211', name: { vi: 'túi' }, factor: 10, sortOrder: 0 },
  ],
  supplierIds: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const SAFE_ID = '01930000-0000-7000-8000-0000000009a1';
const ISSUE_ROW = {
  id: '01930000-0000-7000-8000-000000000301',
  type: 'issue',
  code: 'XH-Q1-0003',
  status: 'completed',
  paymentStatus: null,
  supplierName: null,
  reason: 'expired',
  note: 'Ẩm mốc',
  value: -50_400,
  createdBy: null,
  createdByName: 'Nguyễn Lan',
  occurredAt: '2026-12-04T14:50:00.000Z',
};
const RECEIPT_ROW = {
  ...ISSUE_ROW,
  id: '01930000-0000-7000-8000-000000000302',
  type: 'goods_receipt',
  code: 'PN-Q1-0012',
  paymentStatus: 'unpaid',
  supplierName: 'Lò bánh Đức Phát',
  reason: null,
  note: null,
  value: 1_120_000,
};
const ISSUE = {
  id: ISSUE_ROW.id,
  branchId: IDS.branchQ1,
  warehouseId: '01930000-0000-7000-8000-000000000401',
  kind: 'issue',
  code: 'XH-Q1-0003',
  status: 'completed',
  reason: 'expired',
  note: 'Ẩm mốc',
  stockCountId: null,
  totalValue: -50_400,
  occurredAt: ISSUE_ROW.occurredAt,
  createdBy: null,
  createdAt: ISSUE_ROW.occurredAt,
  reversedAt: null,
  reverseReason: null,
  lines: [
    {
      id: '01930000-0000-7000-8000-000000000311',
      ingredientId: BUN.id,
      quantity: 18,
      unitCost: 2800,
      value: -50_400,
      note: null,
    },
  ],
};
const RECEIPT = {
  id: '01930000-0000-7000-8000-000000000501',
  branchId: IDS.branchQ1,
  warehouseId: ISSUE.warehouseId,
  code: 'PN-Q1-0013',
  supplierId: null,
  supplierName: null,
  supplierInvoiceNumber: null,
  invoiceMediaId: null,
  receivedAt: '2026-12-05T02:40:00.000Z',
  status: 'draft',
  total: 280_000,
  note: null,
  paymentStatus: 'unpaid',
  paidAccountId: null,
  cashVoucherCode: null,
  paidAt: null,
  createdBy: null,
  createdAt: '2026-12-05T02:40:00.000Z',
  completedAt: null,
  completedBy: null,
  reversedAt: null,
  reverseReason: null,
  lines: [],
};

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/inventory/documents') {
    return {
      status: 200,
      body: {
        data: [RECEIPT_ROW, ISSUE_ROW],
        meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      },
    };
  }
  if (path === `/inventory/stock-issues/${ISSUE.id}/reverse`) {
    return { status: 200, body: { data: { ...ISSUE, status: 'reversed' } } };
  }
  if (path === `/inventory/stock-issues/${ISSUE.id}`) {
    return { status: 200, body: { data: ISSUE } };
  }
  if (path === '/inventory/stock-issues') {
    return { status: 201, body: { data: { ...ISSUE, code: 'XH-Q1-0004' } } };
  }
  if (path === '/inventory/ingredients') {
    return { status: 200, body: { data: [BUN] } };
  }
  if (path === '/inventory/suppliers') {
    return { status: 200, body: { data: [] } };
  }
  if (path === '/inventory/payment-accounts') {
    return { status: 200, body: { data: [{ id: SAFE_ID, kind: 'safe', name: 'Két chính' }] } };
  }
  if (path === '/inventory/warehouses') {
    return { status: 200, body: { data: [] } };
  }
  if (path === '/inventory/goods-receipts') {
    return { status: 201, body: { data: RECEIPT } };
  }
  if (path === `/inventory/goods-receipts/${RECEIPT.id}`) {
    return {
      status: 200,
      body: {
        data: {
          ...RECEIPT,
          lines: [
            {
              id: '01930000-0000-7000-8000-000000000511',
              ingredientId: BUN.id,
              unitId: null,
              unitName: BUN.baseUnit,
              unitFactor: 1,
              quantity: 100,
              baseQuantity: 100,
              unitPrice: 2800,
              discount: 0,
              lineTotal: 280_000,
            },
          ],
        },
      },
    };
  }
  if (path.startsWith('/inventory/goods-receipts/') && path.endsWith('/complete')) {
    return { status: 200, body: { data: { ...RECEIPT, status: 'completed' } } };
  }
  return { status: 404, body: {} };
}

const FILTERS = {
  type: 'all',
  status: 'all',
  unpaidOnly: false,
  from: '2026-11-06',
  to: '2026-12-05',
  page: 1,
} as const;

describe('StockDocumentsPage (M6-13)', () => {
  it('lists documents with codes and reverses a write-off with a reason', async () => {
    const onOpenReceipt = vi.fn();
    const { requests } = renderWithApp(
      <StockDocumentsPage
        filters={FILTERS}
        onFiltersChange={vi.fn()}
        onCreateReceipt={vi.fn()}
        onOpenReceipt={onOpenReceipt}
      />,
      { handler: api, permissions: ['inventory.view', 'inventory.issue', 'inventory.view_cost'] },
    );
    const table = await screen.findByRole('table', { name: 'Danh sách phiếu kho' });
    expect(await within(table).findByText('Lò bánh Đức Phát')).toBeTruthy();
    expect(within(table).getByText('Chưa trả')).toBeTruthy();
    expect(within(table).getByText('Hết hạn: Ẩm mốc')).toBeTruthy();
    const user = userEvent.setup();
    await user.click(within(table).getByRole('button', { name: 'PN-Q1-0012' }));
    expect(onOpenReceipt).toHaveBeenCalledWith(RECEIPT_ROW.id);

    await user.click(within(table).getByRole('button', { name: 'XH-Q1-0003' }));
    const dialog = await screen.findByRole('dialog', { name: 'XH-Q1-0003' });
    expect(await within(dialog).findByText('-18 cái')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Đảo phiếu' }));
    const confirm = await screen.findByRole('dialog', { name: 'Đảo phiếu XH-Q1-0003?' });
    await user.type(within(confirm).getByRole('textbox'), 'Lập nhầm');
    await user.click(within(confirm).getByRole('button', { name: 'Đảo phiếu' }));
    expect(await screen.findByText('Đã đảo phiếu XH-Q1-0003.')).toBeTruthy();
    const reversed = requests.find((request) => request.path.endsWith('/reverse'));
    expect(reversed?.body).toEqual({ reason: 'Lập nhầm' });
  });

  it('books a write-off with a reason and a line', async () => {
    const { requests } = renderWithApp(
      <StockDocumentsPage
        filters={FILTERS}
        onFiltersChange={vi.fn()}
        onCreateReceipt={vi.fn()}
        onOpenReceipt={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view', 'inventory.issue'] },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Tạo phiếu xuất huỷ' }));
    const dialog = await screen.findByRole('dialog', { name: 'Phiếu xuất huỷ' });
    await user.click(within(dialog).getByRole('combobox', { name: 'Nguyên liệu 1' }));
    await user.click(await screen.findByRole('option', { name: 'Bánh mì hotdog · NL-002' }));
    await user.type(within(dialog).getByLabelText('Số lượng'), '18');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu và ghi sổ' }));
    expect(await screen.findByText('Đã lưu và ghi sổ phiếu XH-Q1-0004.')).toBeTruthy();
    const created = requests.find(
      (request) => request.method === 'POST' && request.path === '/inventory/stock-issues',
    );
    expect(created?.body).toMatchObject({
      reason: 'damaged',
      lines: [{ ingredientId: BUN.id, quantity: 18, note: null }],
    });
  });
});

describe('GoodsReceiptPage (M6-13)', () => {
  it('drafts a receipt in purchase units and completes it unpaid', async () => {
    const onDone = vi.fn();
    const { requests } = renderWithApp(
      <GoodsReceiptPage receiptId={null} onCreated={vi.fn()} onDone={onDone} />,
      { handler: api, permissions: ['inventory.view', 'inventory.receive'] },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Thêm nguyên liệu' }));
    const lines = screen.getByRole('table', { name: 'Nguyên liệu của phiếu nhập' });
    await user.click(within(lines).getByRole('combobox', { name: 'Nguyên liệu' }));
    await user.click(await screen.findByRole('option', { name: 'Bánh mì hotdog · NL-002' }));
    await user.click(within(lines).getByRole('combobox', { name: 'Đơn vị mua' }));
    await user.click(await screen.findByRole('option', { name: 'túi (10 cái)' }));
    await user.type(within(lines).getByLabelText('Số lượng'), '10');
    await user.type(within(lines).getByLabelText('Đơn giá'), '28000');
    expect(within(lines).getByText('100 cái')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Hoàn tất và ghi sổ' }));
    const confirm = await screen.findByRole('dialog', { name: 'Hoàn tất phiếu nhập mới?' });
    await user.click(within(confirm).getByRole('button', { name: 'Hoàn tất và ghi sổ' }));
    expect(await screen.findByText('Đã hoàn tất và ghi sổ PN-Q1-0013.')).toBeTruthy();
    expect(onDone).toHaveBeenCalled();
    const created = requests.find(
      (request) => request.method === 'POST' && request.path === '/inventory/goods-receipts',
    );
    expect(created?.body).toMatchObject({
      lines: [
        {
          ingredientId: BUN.id,
          unitId: BUN.units[0]?.id,
          quantity: 10,
          unitPrice: 28_000,
          discount: 0,
        },
      ],
    });
    const completed = requests.find((request) => request.path.endsWith('/complete'));
    expect(completed?.body).toEqual({ payment: null });
  });

  it('lets a stock keeper pay the supplier from a fund without cashbook.create (D-67)', async () => {
    const { requests } = renderWithApp(
      <GoodsReceiptPage receiptId={RECEIPT.id} onCreated={vi.fn()} onDone={vi.fn()} />,
      { handler: api, permissions: ['inventory.view', 'inventory.receive'] },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'Thanh toán' }));
    await user.click(
      await screen.findByRole('option', {
        name: 'Trả ngay bằng tiền mặt từ Két chính (ghi sổ quỹ)',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Hoàn tất và ghi sổ' }));
    const confirm = await screen.findByRole('dialog', { name: 'Hoàn tất phiếu nhập PN-Q1-0013?' });
    await user.click(within(confirm).getByRole('button', { name: 'Hoàn tất và ghi sổ' }));
    expect(
      (await screen.findAllByText('Đã hoàn tất và ghi sổ PN-Q1-0013.')).length,
    ).toBeGreaterThan(0);
    const completed = requests.find((request) => request.path.endsWith('/complete'));
    expect(completed?.body).toEqual({ payment: { accountId: SAFE_ID, note: null } });
    expect(requests.filter((request) => request.path.endsWith('/complete'))).toHaveLength(1);
  });
});
