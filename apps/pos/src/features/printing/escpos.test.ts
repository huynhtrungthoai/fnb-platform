import { describe, expect, it } from 'vitest';

import { ESC_POS, rasterCommand, renderText, toPrinterText } from './escpos';

import type { PrintDocument } from '@fnb/pos-core';

const doc: PrintDocument = {
  paper: 'k57',
  charsPerLine: 32,
  copies: 2,
  blocks: [
    { type: 'line', text: 'Bánh kẹp', align: 'center', size: 'large', bold: true },
    { type: 'divider', style: 'single' },
    { type: 'qr', data: 'x' },
    { type: 'cut' },
  ],
};

function contains(bytes: Uint8Array, part: readonly number[]): boolean {
  const text = Array.from(bytes).join(',');
  return text.includes(part.join(','));
}

describe('ESC/POS text renderer (PRINT-08, 09)', () => {
  it('drops accents for printers without a Vietnamese code page', () => {
    expect(String.fromCharCode(...toPrinterText('Đơn hàng ₫'))).toBe('Don hang ?');
  });

  it('aligns, sizes, divides and cuts, once per copy', () => {
    const bytes = renderText(doc);
    expect(contains(bytes, [...ESC_POS.alignCenter, ...ESC_POS.boldOn, ...ESC_POS.sizeLarge])).toBe(
      true,
    );
    expect(contains(bytes, toPrinterText('-'.repeat(32)))).toBe(true);
    expect(contains(bytes, ESC_POS.cut)).toBe(true);
    const inits = Array.from(bytes).filter(
      (byte, index, all) => byte === 0x1b && all[index + 1] === 0x40,
    );
    expect(inits).toHaveLength(2);
  });
});

describe('raster packing (PRINT-08 image mode)', () => {
  it('packs dark pixels into GS v 0 bits, eight dots a byte', () => {
    const width = 9;
    const rgba = new Uint8ClampedArray(width * 4).fill(255);
    // Dots 0 and 8 are black.
    for (const x of [0, 8]) {
      rgba.set([0, 0, 0, 255], x * 4);
    }
    const bytes = rasterCommand(rgba, width, 1);
    expect(Array.from(bytes.slice(0, 8))).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 1, 0]);
    expect(Array.from(bytes.slice(8))).toEqual([0b1000_0000, 0b1000_0000]);
  });
});
