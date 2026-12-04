import { localize } from '@fnb/i18n';
import {
  DEFAULT_RECEIPT_TEMPLATE,
  buildBillDocument,
  buildRefundSlipDocument,
  sampleBillData,
} from '@fnb/pos-core';

import { i18n } from '../../lib/i18n';
import { formatQueueNumber } from '../payment/queue-number';
import { draftTotals } from '../sale/draft-store';
import { createPrintText } from './print-text';

import type { LocalOrder, LocalRefund } from '../payment/order-history';
import type { DraftOrder } from '../sale/draft-schema';
import type { LocalizedText, PaymentMethod, SyncSnapshot } from '@fnb/contract';
import type {
  BillData,
  PaperSettings,
  PrintDocument,
  ReceiptTemplate,
  StoreInfo,
} from '@fnb/pos-core';

/** Store details printed at the top (branch `receipt` settings, PRINT-02). */
export function storeInfo(snapshot: SyncSnapshot | null): StoreInfo {
  const receipt = snapshot?.settings.receipt;
  return {
    name: receipt?.businessName ?? snapshot?.branch.name ?? '',
    address: receipt?.address ?? null,
    phone: receipt?.phone ?? null,
    taxCode: receipt?.taxCode ?? null,
  };
}

/** Method names printed on the bill, in the receipt language (D-39). */
export function methodName(method: PaymentMethod, locale: 'vi' | 'en' = 'vi'): string {
  const t = i18n.getFixedT(locale, 'print');
  switch (method) {
    case 'cash':
      return t('methods.cash');
    case 'qr':
      return t('methods.qr');
    case 'bank_transfer':
      return t('methods.bankTransfer');
    case 'card':
      return t('methods.card');
    case 'ewallet':
      return t('methods.ewallet');
    case 'other':
      return t('methods.other');
  }
}

/** The branch's receipt template from the snapshot (PRINT-21, M3-32), else the default. */
export function receiptTemplate(snapshot: SyncSnapshot | null): ReceiptTemplate {
  return snapshot?.receiptTemplate ?? DEFAULT_RECEIPT_TEMPLATE;
}

/** A sample bill to preview the branch's template on K57 and K80 (PRINT-23). */
export function sampleBillDocument(
  snapshot: SyncSnapshot | null,
  paper: PaperSettings,
): PrintDocument {
  const t = i18n.getFixedT('vi', 'print');
  const store = storeInfo(snapshot);
  const data = sampleBillData({
    store: {
      name: store.name || t('sample.store'),
      address: store.address ?? t('sample.address'),
      phone: store.phone ?? t('sample.phone'),
      taxCode: store.taxCode,
    },
    cashierName: t('sample.cashier'),
    items: [
      { name: { vi: t('sample.item1') }, price: 55_000, quantity: 2 },
      { name: { vi: t('sample.item2') }, price: 69_000, quantity: 1, note: t('sample.note') },
      { name: { vi: t('sample.item3') }, price: 29_000, quantity: 1 },
    ],
    method: methodName('cash'),
  });
  return buildBillDocument(
    data,
    paper,
    createPrintText('vi', snapshot?.settings.timezone),
    receiptTemplate(snapshot),
  );
}

/** Paper of the receipt printer; K80 until printers are set up (M3-31). */
export const DEFAULT_PAPER: PaperSettings = { paper: 'k80' };

/**
 * The bill of a paid order, or the provisional bill of the order on screen (POS-32). `reprint`
 * marks a copy printed again from the order list (PRINT-24).
 */
export function billDocument(
  order: DraftOrder | LocalOrder,
  options: {
    kind: 'bill' | 'provisional';
    snapshot: SyncSnapshot | null;
    cashierName: string;
    paper?: PaperSettings;
    reprintCount?: number;
  },
): PrintDocument {
  const totals = draftTotals(order, options.snapshot);
  const payments = order.payments;
  const cash = payments.filter((payment) => payment.method === 'cash');
  const isLocal = 'queueNumber' in order;
  const data: BillData = {
    kind: options.kind,
    store: storeInfo(options.snapshot),
    invoiceNumber: order.invoiceNumber,
    queueNumber: isLocal ? formatQueueNumber(order.queueNumber, order.queuePrefix) : null,
    orderType: order.orderType,
    cashierName: options.cashierName,
    createdAt: isLocal ? order.paidAt : order.updatedAt,
    lines: order.cart.lines,
    surcharges: order.surcharges,
    totals,
    payments:
      options.kind === 'bill'
        ? payments.map((payment) => ({
            method: methodName(payment.method),
            amount: payment.amount,
          }))
        : [],
    cashReceived:
      cash.length > 0 ? cash.reduce((sum, item) => sum + (item.tendered ?? 0), 0) : null,
    change: cash.length > 0 ? cash.reduce((sum, item) => sum + item.change, 0) : null,
    roundingAmount: payments.reduce((sum, payment) => sum + payment.roundingAmount, 0),
    tipAmount:
      options.kind === 'bill' ? payments.reduce((sum, item) => sum + item.tipAmount, 0) : 0,
    reprintCount: options.reprintCount ?? 0,
    transferQr: null,
  };
  return buildBillDocument(
    data,
    options.paper ?? DEFAULT_PAPER,
    createPrintText('vi', options.snapshot?.settings.timezone),
    receiptTemplate(options.snapshot),
  );
}

/**
 * The slip of a refund given on the device (POS-23, M3-39): lines, cash given back, signatures.
 * The order is one of this device or, online, of another device of the branch (M3-42).
 */
export function refundSlipDocument(
  order: { invoiceNumber: string; lines: readonly { lineId: string; name: LocalizedText }[] },
  refund: LocalRefund,
  options: { snapshot: SyncSnapshot | null; deviceName: string; paper?: PaperSettings },
): PrintDocument {
  return buildRefundSlipDocument(
    {
      store: storeInfo(options.snapshot),
      code: refund.code,
      invoiceNumber: order.invoiceNumber,
      createdAt: refund.at,
      cashierName: refund.byName,
      deviceName: options.deviceName,
      approvedBy: refund.approverName,
      reason: refund.reason,
      isFull: refund.isFull,
      lines: refund.items.map((item) => {
        const line = order.lines.find((row) => row.lineId === item.lineId);
        return {
          name: line ? localize(line.name, 'vi') : '',
          quantity: item.quantity,
          amount: item.amount,
        };
      }),
      amount: refund.amount,
    },
    options.paper ?? DEFAULT_PAPER,
    createPrintText('vi', options.snapshot?.settings.timezone),
  );
}
