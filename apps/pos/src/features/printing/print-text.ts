import { formatDateTime } from '@fnb/i18n';

import { i18n } from '../../lib/i18n';

import type { Locale } from '@fnb/contract';
import type { PrintText } from '@fnb/pos-core';

const NUMBER = new Intl.NumberFormat('vi-VN');

/**
 * Labels and formatters of printed documents (PRINT-02), from the `print` strings in `locale`.
 * Customer receipts are printed in Vietnamese (D-39), whatever the screen language.
 */
export function createPrintText(locale: Locale = 'vi', timeZone?: string): PrintText {
  const t = i18n.getFixedT(locale, 'print');
  return {
    labels: {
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
      testPageTitle: t('testPageTitle'),
      printer: (name) => t('printer', { name }),
      paper: (paper, chars) => t('paper', { paper: paper.toUpperCase(), chars: String(chars) }),
      testSample: t('testSample'),
      testLarge: t('testLarge'),
    },
    format: {
      // Receipts print amounts without the currency sign, as on the mockup ("198.000").
      money: (amount) => NUMBER.format(amount),
      dateTime: (value) => formatDateTime(value, locale, timeZone),
      number: (value) => NUMBER.format(value),
    },
  };
}
