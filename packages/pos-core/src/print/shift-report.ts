import { writeStoreHeader } from './bill.js';
import { DocumentBuilder } from './layout.js';

import type { StoreInfo } from './bill.js';
import type { PaperSettings, PrintDocument } from './document.js';
import type { PrintText } from './labels.js';

/** Revenue of one payment method. */
export interface MethodRevenue {
  method: string;
  amount: number;
}

/** What the shift report prints (CASH-07, PRINT-26; mockup `pos-shift-summary`). */
export interface ShiftReportData {
  store: StoreInfo;
  /** Code of the session (`CA-Q1-0005`, or the device's provisional one; M3-41). */
  sessionCode?: string | null;
  cashierName: string;
  deviceName: string;
  openedAt: string;
  /** Null while the shift is open: the report is marked provisional. */
  closedAt: string | null;
  printedAt: string;
  orderCount: number;
  revenue: number;
  revenueByMethod: readonly MethodRevenue[];
  discountTotal: number;
  voidCount: number;
  voidTotal: number;
  refundTotal: number;
  openingCash: number;
  cashSales: number;
  /** Cash tips kept in the drawer (PAY-05); counted in the expected cash. */
  cashTips?: number;
  cashRefunds: number;
  payIns: number;
  payOuts: number;
  /** Null when the person printing may not see it (`cash.view_expected`) or counts blind (14). */
  expectedCash: number | null;
  /** Null until the cash is counted at closing. */
  countedCash: number | null;
  note: string | null;
}

/** The shift report, provisional while the shift is open (PRINT-26). */
export function buildShiftReportDocument(
  data: ShiftReportData,
  paper: PaperSettings,
  text: PrintText,
  copies = 1,
): PrintDocument {
  const { labels, format } = text;
  const doc = new DocumentBuilder(paper);
  const money = format.money;
  // Amounts taken out of the drawer print with a minus sign, but 0 stays "0".
  const minus = (amount: number) => money(amount === 0 ? 0 : -amount);

  writeStoreHeader(doc, data.store, { logo: false, storeInfo: true, taxCode: false }, text);
  doc.text(data.closedAt ? labels.shiftReportTitle : labels.shiftReportProvisionalTitle, {
    align: 'center',
    bold: true,
  });
  if (data.sessionCode) {
    doc.text(labels.slipNumber(data.sessionCode), { align: 'center' });
  }
  doc.text(
    labels.shiftPeriod(
      format.dateTime(data.openedAt),
      data.closedAt ? format.dateTime(data.closedAt) : null,
    ),
  );
  doc.text(labels.cashier(data.cashierName));
  doc.text(labels.device(data.deviceName));
  doc.divider();

  doc.pair(labels.orderCount, String(data.orderCount));
  doc.pair(labels.revenue, money(data.revenue), { bold: true });
  for (const method of data.revenueByMethod) {
    doc.pair(method.method, money(method.amount), { indent: 2 });
  }
  doc.pair(labels.discount, money(data.discountTotal));
  doc.pair(labels.voids(data.voidCount), money(data.voidTotal));
  doc.pair(labels.refunds, money(data.refundTotal));
  doc.divider();

  doc.pair(labels.openingCash, money(data.openingCash));
  doc.pair(labels.cashSales, money(data.cashSales));
  if ((data.cashTips ?? 0) > 0) {
    doc.pair(labels.cashTips, money(data.cashTips ?? 0));
  }
  doc.pair(labels.cashRefunds, minus(data.cashRefunds));
  doc.pair(labels.payIns, money(data.payIns));
  doc.pair(labels.payOuts, minus(data.payOuts));
  if (data.expectedCash !== null) {
    doc.pair(labels.expectedCash, money(data.expectedCash), { bold: true });
  }
  if (data.countedCash !== null) {
    doc.pair(labels.countedCash, money(data.countedCash), { bold: true });
    if (data.expectedCash !== null) {
      doc.pair(labels.difference, money(data.countedCash - data.expectedCash), { bold: true });
    }
  }
  if (data.note) {
    doc.text(`${labels.note}: ${data.note}`);
  }
  doc.divider();
  doc.text(labels.printedAt(format.dateTime(data.printedAt)), { align: 'center' });
  doc.feed(2);
  doc.cut();
  return doc.build(copies);
}
