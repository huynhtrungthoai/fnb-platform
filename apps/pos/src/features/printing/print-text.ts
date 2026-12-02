import { formatDateTime } from '@fnb/i18n';
import { printLabelsFrom } from '@fnb/pos-core';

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
    // Keys come from `printLabelsFrom`; the default value only shows if one were missing.
    labels: printLabelsFrom((key, params) => t(key, { ...params, defaultValue: key })),
    format: {
      // Receipts print amounts without the currency sign, as on the mockup ("198.000").
      money: (amount) => NUMBER.format(amount),
      dateTime: (value) => formatDateTime(value, locale, timeZone),
      number: (value) => NUMBER.format(value),
    },
  };
}
