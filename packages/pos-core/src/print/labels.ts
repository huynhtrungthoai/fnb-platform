import type { OrderType } from '@fnb/contract';

/**
 * Text printed by the templates, already translated. `pos-core` does not import i18n
 * (40 section 3): the app fills this from its `print` strings in the receipt language, which is
 * Vietnamese for customer receipts (D-39).
 */
export interface PrintLabels {
  billTitle: string;
  provisionalTitle: string;
  /** PRINT-24: "BẢN IN LẠI (lần 2)". */
  reprint: (count: number) => string;
  /** The call number printed large (POS-09), for example "#045". */
  queueNumber: (number: string) => string;
  cashier: (name: string) => string;
  orderType: Record<OrderType, string>;
  taxCode: (code: string) => string;
  columnItem: string;
  columnQuantity: string;
  columnPrice: string;
  columnAmount: string;
  /** A line discount under the item. */
  itemDiscount: string;
  subtotal: string;
  discount: string;
  serviceCharge: string;
  /** VAT of one rate, for example "VAT 8%". */
  vat: (rate: string) => string;
  total: string;
  cashReceived: string;
  change: string;
  rounding: string;
  /** PAY-05: tip, outside the order total. */
  tip: string;
  scanToPay: string;
  wifi: (text: string) => string;

  shiftReportTitle: string;
  /** Report printed while the shift is still open. */
  shiftReportProvisionalTitle: string;
  device: (name: string) => string;
  /** Opening and closing time, already formatted; `closedAt` is null while open. */
  shiftPeriod: (openedAt: string, closedAt: string | null) => string;
  orderCount: string;
  revenue: string;
  voids: (count: number) => string;
  refunds: string;
  openingCash: string;
  cashSales: string;
  /** Cash tips kept in the drawer (14: expected cash). */
  cashTips: string;
  cashRefunds: string;
  payIns: string;
  payOuts: string;
  expectedCash: string;
  countedCash: string;
  difference: string;
  note: string;
  printedAt: (dateTime: string) => string;

  payInTitle: string;
  payOutTitle: string;
  slipNumber: (number: string) => string;
  approvedBy: (name: string) => string;
  reason: string;
  amount: string;
  signatureCashier: string;
  signatureOther: string;

  /** Refund slip (M3-39). */
  refundTitle: string;
  /** "Hoàn cho HĐ Q1-P01-000123". */
  refundFor: (invoiceNumber: string) => string;
  refundFull: string;
  refundTotal: string;
  signatureCustomer: string;

  /** Kitchen and void tickets (M4-14). */
  voidBanner: string;
  voidHint: string;
  priorityRush: string;
  priorityLater: string;
  /** "HĐ Q1-P01-000123". */
  ticketInvoice: (invoiceNumber: string) => string;

  testPageTitle: string;
  printer: (name: string) => string;
  paper: (paper: string, charsPerLine: number) => string;
  /** A sentence with every Vietnamese diacritic (PRINT-14). */
  testSample: string;
  testLarge: string;
}

/** Formatting the app supplies, in the receipt language (40 section 8). */
export interface PrintFormatters {
  /** Amount without currency sign, as on the mockup: "198.000". */
  money: (amount: number) => string;
  /** Date and time in the branch's time zone. */
  dateTime: (isoDateTime: string) => string;
  /** A rate such as 8 or 7.5, without the percent sign. */
  number: (value: number) => string;
}

/** Labels and formatters, passed together to every template. */
export interface PrintText {
  labels: PrintLabels;
  format: PrintFormatters;
}

/** Translates a key of the `print` strings; the app passes its i18n `t` (40 section 3). */
export type PrintTranslate = (key: string, params?: Record<string, string>) => string;

/**
 * Labels of printed documents from the `print` strings (PRINT-02). `pos-core` does not import
 * i18n: the app passes `t` fixed to the receipt language, so POS and Admin previews print the
 * same words.
 */
export function printLabelsFrom(t: PrintTranslate): PrintLabels {
  return {
    billTitle: t('billTitle'),
    provisionalTitle: t('provisionalTitle'),
    reprint: (count) => t('reprint', { count: String(count) }),
    queueNumber: (number) => t('queueNumber', { number }),
    cashier: (name) => t('cashier', { name }),
    orderType: {
      dine_in: t('orderTypes.dineIn'),
      takeaway: t('orderTypes.takeaway'),
      delivery: t('orderTypes.delivery'),
    },
    taxCode: (code) => t('taxCode', { code }),
    columnItem: t('columnItem'),
    columnQuantity: t('columnQuantity'),
    columnPrice: t('columnPrice'),
    columnAmount: t('columnAmount'),
    itemDiscount: t('itemDiscount'),
    subtotal: t('subtotal'),
    discount: t('discount'),
    serviceCharge: t('serviceCharge'),
    vat: (rate) => t('vat', { rate }),
    total: t('total'),
    cashReceived: t('cashReceived'),
    change: t('change'),
    rounding: t('rounding'),
    tip: t('tip'),
    scanToPay: t('scanToPay'),
    wifi: (text) => t('wifi', { text }),
    shiftReportTitle: t('shiftReportTitle'),
    shiftReportProvisionalTitle: t('shiftReportProvisionalTitle'),
    device: (name) => t('device', { name }),
    shiftPeriod: (openedAt, closedAt) =>
      t('shiftPeriod', { openedAt, closedAt: closedAt ?? t('shiftOpen') }),
    orderCount: t('orderCount'),
    revenue: t('revenue'),
    voids: (count) => t('voids', { count: String(count) }),
    refunds: t('refunds'),
    openingCash: t('openingCash'),
    cashSales: t('cashSales'),
    cashTips: t('cashTips'),
    cashRefunds: t('cashRefunds'),
    payIns: t('payIns'),
    payOuts: t('payOuts'),
    expectedCash: t('expectedCash'),
    countedCash: t('countedCash'),
    difference: t('difference'),
    note: t('note'),
    printedAt: (dateTime) => t('printedAt', { dateTime }),
    payInTitle: t('payInTitle'),
    payOutTitle: t('payOutTitle'),
    slipNumber: (number) => t('slipNumber', { number }),
    approvedBy: (name) => t('approvedBy', { name }),
    reason: t('reason'),
    amount: t('amount'),
    signatureCashier: t('signatureCashier'),
    signatureOther: t('signatureOther'),
    refundTitle: t('refundTitle'),
    refundFor: (invoiceNumber) => t('refundFor', { number: invoiceNumber }),
    refundFull: t('refundFull'),
    refundTotal: t('refundTotal'),
    signatureCustomer: t('signatureCustomer'),
    voidBanner: t('voidBanner'),
    voidHint: t('voidHint'),
    priorityRush: t('priorityRush'),
    priorityLater: t('priorityLater'),
    ticketInvoice: (invoiceNumber) => t('ticketInvoice', { number: invoiceNumber }),
    testPageTitle: t('testPageTitle'),
    printer: (name) => t('printer', { name }),
    paper: (paper, chars) => t('paper', { paper: paper.toUpperCase(), chars: String(chars) }),
    testSample: t('testSample'),
    testLarge: t('testLarge'),
  };
}
