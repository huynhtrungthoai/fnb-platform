import { writeStoreHeader } from './bill.js';
import { DocumentBuilder } from './layout.js';

import type { StoreInfo } from './bill.js';
import type { PaperSettings, PrintDocument } from './document.js';
import type { PrintText } from './labels.js';

/** One line given back. */
export interface RefundSlipLine {
  name: string;
  quantity: number;
  amount: number;
}

/** What a refund slip prints (POS-23, PAY-20; M3-39, mockup `pos-order-detail`). */
export interface RefundSlipData {
  store: StoreInfo;
  /** `HT-Q1-0003`, or the device's provisional code while offline (M3-41). */
  code: string | null;
  /** Invoice number of the order the money comes from. */
  invoiceNumber: string;
  createdAt: string;
  cashierName: string;
  deviceName: string;
  approvedBy: string | null;
  reason: string;
  isFull: boolean;
  lines: readonly RefundSlipLine[];
  /** Cash given back. */
  amount: number;
}

/** The refund slip: what goes back, the cash handed over, room for two signatures. */
export function buildRefundSlipDocument(
  data: RefundSlipData,
  paper: PaperSettings,
  text: PrintText,
  copies = 1,
): PrintDocument {
  const { labels, format } = text;
  const doc = new DocumentBuilder(paper);

  writeStoreHeader(doc, data.store, { logo: false, storeInfo: true, taxCode: false }, text);
  doc.text(labels.refundTitle, { align: 'center', bold: true });
  doc.pair(data.code ? labels.slipNumber(data.code) : '', format.dateTime(data.createdAt));
  doc.text(labels.refundFor(data.invoiceNumber));
  doc.text(labels.cashier(data.cashierName));
  doc.text(labels.device(data.deviceName));
  if (data.approvedBy) {
    doc.text(labels.approvedBy(data.approvedBy));
  }
  doc.divider();
  if (data.isFull) {
    doc.text(labels.refundFull, { bold: true });
  }
  for (const line of data.lines) {
    doc.pair(`${String(line.quantity)} x ${line.name}`, format.money(line.amount));
  }
  doc.divider();
  doc.text(`${labels.reason}: ${data.reason}`);
  doc.pair(labels.refundTotal, format.money(data.amount), { bold: true });
  doc.divider();
  doc.pair(labels.signatureCashier, labels.signatureCustomer);
  doc.feed(4);
  doc.cut();
  return doc.build(copies);
}
