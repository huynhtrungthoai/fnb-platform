import { calculateTotals } from '../totals/totals.js';

import type { BillData, StoreInfo } from './bill.js';
import type { LocalizedText, OrderLine } from '@fnb/contract';

/** Texts of the sample bill, translated by the app (pos-core holds no display text). */
export interface SampleBillText {
  store: StoreInfo;
  cashierName: string;
  /** Three sample items: name, then the price of one. */
  items: readonly { name: LocalizedText; price: number; quantity: number; note?: string }[];
  /** Name of the payment method printed under the total. */
  method: string;
}

const SAMPLE_ID = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/**
 * A paid bill with sample data, to preview a template on K57 and K80 (PRINT-23) the same way on
 * Admin and on the POS. Totals come from `calculateTotals`, so the preview adds up.
 */
export function sampleBillData(text: SampleBillText): BillData {
  const lines: OrderLine[] = text.items.map((item, index) => ({
    id: SAMPLE_ID(index + 1),
    productId: SAMPLE_ID(index + 101),
    variantId: null,
    name: item.name,
    variantName: null,
    unitPrice: item.price,
    modifiers: [],
    quantity: item.quantity,
    note: item.note ?? null,
    taxRatePercent: null,
    discount: null,
    status: 'pending',
  }));
  const totals = calculateTotals({ lines, orderDiscount: null, surcharges: [] });
  const cashReceived = Math.ceil(totals.total / 100_000) * 100_000;
  return {
    kind: 'bill',
    store: text.store,
    invoiceNumber: 'Q1-P01-000318',
    queueNumber: '045',
    orderType: 'dine_in',
    cashierName: text.cashierName,
    createdAt: '2026-11-26T12:31:00.000Z',
    lines,
    surcharges: [],
    totals,
    payments: [{ method: text.method, amount: totals.total }],
    cashReceived,
    change: cashReceived - totals.total,
    roundingAmount: 0,
    reprintCount: 0,
    transferQr: null,
  };
}
