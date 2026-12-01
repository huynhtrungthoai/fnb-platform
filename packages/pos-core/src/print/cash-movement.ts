import { writeStoreHeader } from './bill.js';
import { DocumentBuilder } from './layout.js';

import type { StoreInfo } from './bill.js';
import type { PaperSettings, PrintDocument } from './document.js';
import type { PrintText } from './labels.js';

/** What a pay-in or pay-out slip prints (CASH-04, PRINT-20; mockup `pos-cash-inout`). */
export interface CashMovementData {
  kind: 'pay_in' | 'pay_out';
  store: StoreInfo;
  slipNumber: string | null;
  createdAt: string;
  cashierName: string;
  deviceName: string;
  /** Manager who approved it on the spot, when over the cashier's limit. */
  approvedBy: string | null;
  reason: string | null;
  amount: number;
}

/** The pay-in / pay-out slip, with room for two signatures. */
export function buildCashMovementDocument(
  data: CashMovementData,
  paper: PaperSettings,
  text: PrintText,
  copies = 1,
): PrintDocument {
  const { labels, format } = text;
  const doc = new DocumentBuilder(paper);

  writeStoreHeader(doc, data.store, { logo: false, storeInfo: true, taxCode: false }, text);
  doc.text(data.kind === 'pay_in' ? labels.payInTitle : labels.payOutTitle, {
    align: 'center',
    bold: true,
  });
  doc.pair(
    data.slipNumber ? labels.slipNumber(data.slipNumber) : '',
    format.dateTime(data.createdAt),
  );
  doc.text(labels.cashier(data.cashierName));
  doc.text(labels.device(data.deviceName));
  if (data.approvedBy) {
    doc.text(labels.approvedBy(data.approvedBy));
  }
  doc.divider();
  if (data.reason) {
    doc.text(`${labels.reason}: ${data.reason}`);
  }
  doc.pair(labels.amount, format.money(data.amount), { bold: true });
  doc.divider();
  doc.pair(labels.signatureCashier, labels.signatureOther);
  doc.feed(4);
  doc.cut();
  return doc.build(copies);
}
