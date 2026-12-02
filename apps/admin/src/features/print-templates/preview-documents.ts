import { formatDateTime } from '@fnb/i18n';
import {
  buildBillDocument,
  printDocumentToText,
  printLabelsFrom,
  sampleBillData,
} from '@fnb/pos-core';

import { i18n } from '../../lib/i18n';

import type { BranchSettings, ReceiptTemplateSettings } from '@fnb/contract';
import type { PaperSize, PrintText } from '@fnb/pos-core';

const NUMBER = new Intl.NumberFormat('vi-VN');

/** Labels of printed receipts in Vietnamese (D-39), as the POS prints them. */
function receiptText(timeZone: string | undefined): PrintText {
  const t = i18n.getFixedT('vi', 'print');
  return {
    // Keys come from `printLabelsFrom`; the default value only shows if one were missing.
    labels: printLabelsFrom((key, params) => t(key, { ...params, defaultValue: key })),
    format: {
      money: (amount) => NUMBER.format(amount),
      dateTime: (value) => formatDateTime(value, 'vi', timeZone),
      number: (value) => NUMBER.format(value),
    },
  };
}

/**
 * PRINT-23 on Admin: the receipt with sample items as the POS will print it with `template`, on
 * one paper width, as plain text for `ReceiptPreview`. The layout is `pos-core`'s, the same code
 * the POS runs, so what is seen here is what prints.
 */
export function previewReceipt(
  template: ReceiptTemplateSettings,
  settings: BranchSettings | undefined,
  branchName: string,
  paper: PaperSize,
): string {
  const t = i18n.getFixedT('vi', 'print');
  const receipt = settings?.receipt;
  const data = sampleBillData({
    store: {
      name: receipt?.businessName ?? (branchName || t('sample.store')),
      address: receipt?.address ?? t('sample.address'),
      phone: receipt?.phone ?? t('sample.phone'),
      taxCode: receipt?.taxCode ?? null,
    },
    cashierName: t('sample.cashier'),
    items: [
      { name: { vi: t('sample.item1') }, price: 55_000, quantity: 2 },
      { name: { vi: t('sample.item2') }, price: 69_000, quantity: 1, note: t('sample.note') },
      { name: { vi: t('sample.item3') }, price: 29_000, quantity: 1 },
    ],
    method: t('methods.cash'),
  });
  return printDocumentToText(
    buildBillDocument(data, { paper }, receiptText(settings?.timezone), template),
  );
}
