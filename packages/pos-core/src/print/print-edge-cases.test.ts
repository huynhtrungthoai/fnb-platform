import { describe, expect, it } from 'vitest';

import { makeLine } from '../test/lines.js';
import { PRINT_TEXT } from '../test/print-fixture.js';
import { calculateTotals } from '../totals/totals.js';
import { DEFAULT_RECEIPT_TEMPLATE, buildBillDocument, pickNames, type BillData } from './bill.js';
import { ruler } from './test-page.js';
import { printDocumentToText } from './text-preview.js';

import type { PaperSize } from './document.js';
import type { OrderLine } from '@fnb/contract';

const STORE = { name: 'Quán thử', address: null, phone: null, taxCode: null };

function bill(lines: OrderLine[]): BillData {
  const totals = calculateTotals({ lines });
  return {
    kind: 'bill',
    store: STORE,
    invoiceNumber: null,
    queueNumber: null,
    orderType: 'takeaway',
    cashierName: 'An',
    createdAt: '2026-12-01T05:00:00.000Z',
    lines,
    surcharges: [],
    totals,
    payments: [],
    cashReceived: null,
    change: null,
    roundingAmount: -400,
    reprintCount: 0,
    transferQr: null,
  };
}

describe.each<PaperSize>(['k57', 'k80'])('bill edge cases on %s', (paper) => {
  it('wraps a very long name and keeps huge amounts whole', () => {
    const lines = [
      makeLine(1, 999_999_000, 999, {
        name: {
          vi: 'Combo gia đình siêu to khổng lồ gồm burger bò phô mai hai tầng và khoai tây chiên',
        },
      }),
    ];
    const document = buildBillDocument(bill(lines), { paper }, PRINT_TEXT);
    const output = printDocumentToText(document);
    const total = PRINT_TEXT.format.money(999_999_000 * 999);
    expect(output).toContain(total);
    for (const block of document.blocks) {
      if (block.type === 'line') {
        expect(Array.from(block.text).length).toBeLessThanOrEqual(document.charsPerLine);
      }
    }
    expect(output.replace(/\s+/g, ' ')).toContain('khổng lồ gồm burger');
  });

  it('prints an empty bill and the cash rounding line', () => {
    const output = printDocumentToText(buildBillDocument(bill([]), { paper }, PRINT_TEXT));
    expect(output).toContain('Làm tròn');
    expect(output).toContain('-400');
    expect(output).not.toContain('Giảm giá');
  });
});

describe('print helpers', () => {
  it('falls back to Vietnamese when English is missing', () => {
    expect(pickNames({ vi: 'Trà đá' }, 'en')).toEqual(['Trà đá']);
    expect(pickNames({ vi: 'Trà đá' }, 'both')).toEqual(['Trà đá']);
    expect(pickNames({ vi: 'Trà đá', en: 'Iced tea' }, 'both')).toEqual(['Trà đá', 'Iced tea']);
  });

  it('builds a ruler of exactly the line width', () => {
    expect(ruler(12)).toBe('123456789012');
  });

  it('keeps the default template in Vietnamese with VAT off (D-28, D-39)', () => {
    expect(DEFAULT_RECEIPT_TEMPLATE.language).toBe('vi');
    expect(DEFAULT_RECEIPT_TEMPLATE.blocks.vat).toBe(false);
  });
});
