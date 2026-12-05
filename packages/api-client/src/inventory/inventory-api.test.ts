import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { createFakeFetch, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';

const BRANCH = '0190a000-0000-7000-8000-000000000002';
const INGREDIENT = '0190a000-0000-7000-8000-000000000011';
const RECEIPT = '0190a000-0000-7000-8000-000000000021';
const REFUND = '0190a000-0000-7000-8000-000000000031';
const ORDER = '0190a000-0000-7000-8000-000000000041';

const CARD = {
  ingredientId: INGREDIENT,
  branchId: BRANCH,
  from: '2026-12-01',
  to: '2026-12-02',
  openingQuantity: 10,
  lines: [],
  totalIn: 0,
  totalOut: 0,
  closingQuantity: 10,
  currentQuantity: 10,
  currentAvgCost: null,
};

const RECEIPT_BODY = {
  id: RECEIPT,
  branchId: BRANCH,
  warehouseId: '0190a000-0000-7000-8000-000000000051',
  code: 'PN-Q1-0001',
  supplierId: null,
  supplierName: null,
  supplierInvoiceNumber: null,
  invoiceMediaId: null,
  receivedAt: '2026-12-02T02:00:00.000Z',
  status: 'completed',
  total: 300_000,
  note: null,
  paymentStatus: 'unpaid',
  paidAccountId: null,
  cashVoucherCode: null,
  paidAt: null,
  createdBy: null,
  createdAt: '2026-12-02T02:00:00.000Z',
  completedAt: '2026-12-02T02:00:00.000Z',
  completedBy: null,
  reversedAt: null,
  reverseReason: null,
  lines: [],
};

const RETURN_STATE = {
  refundId: REFUND,
  refundCode: 'HT-Q1-0001',
  orderId: ORDER,
  isReturned: true,
  returnedAt: '2026-12-02T03:00:00.000Z',
  returnedBy: null,
  note: null,
  value: null,
  isAutoReturned: false,
  autoReturnedAt: null,
  autoValue: null,
  autoReturnedItemIds: [],
  canReturn: false,
  hasUnservedItems: false,
  lines: [],
};

describe('inventory api', () => {
  it('reads a stock card, completes a receipt and returns a refund to stock', async () => {
    const fake = createFakeFetch((request) => {
      if (request.url.includes('/stock-card')) {
        return { status: 200, body: { data: CARD } };
      }
      if (request.url.includes('/goods-receipts')) {
        return { status: 200, body: { data: RECEIPT_BODY } };
      }
      if (request.url.includes('/refund-returns')) {
        return { status: 200, body: { data: RETURN_STATE } };
      }
      return { status: 200, body: { data: [] } };
    });
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: createMemoryTokenStore(tokens('a')),
      fetch: fake.fetchFn,
    });
    const card = await client.stock.card({
      ingredientId: INGREDIENT,
      from: '2026-12-01',
      to: '2026-12-02',
      groupSales: true,
    });
    expect(card.closingQuantity).toBe(10);
    const receipt = await client.stockDocuments.completeReceipt(RECEIPT, { payment: null });
    expect(receipt.code).toBe('PN-Q1-0001');
    const state = await client.stock.returnRefund({ refundId: REFUND, note: null });
    expect(state.isReturned).toBe(true);
    await client.stock.levels({ alertsOnly: true });
    expect(fake.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      `GET http://api.test/inventory/stock-card?ingredientId=${INGREDIENT}&from=2026-12-01&to=2026-12-02&groupSales=true`,
      `POST http://api.test/inventory/goods-receipts/${RECEIPT}/complete`,
      'POST http://api.test/inventory/refund-returns',
      'GET http://api.test/inventory/stock?alertsOnly=true',
    ]);
    expect(fake.requests[1]?.body).toEqual({ payment: null });
  });
});
