import { describe, expect, it } from 'vitest';

import { DocumentBuilder, pad, textWidth, wrapText } from './layout.js';
import { printDocumentToText } from './text-preview.js';

describe('textWidth', () => {
  it('counts Vietnamese letters once, whatever the input normalisation', () => {
    expect(textWidth('Phô mai')).toBe(7);
    expect(textWidth('Phô mai')).toBe(7);
  });
});

describe('wrapText', () => {
  it('wraps at spaces and never loses a character', () => {
    expect(wrapText('Hotdog phô mai xúc xích Đức cỡ lớn', 12)).toEqual([
      'Hotdog phô',
      'mai xúc xích',
      'Đức cỡ lớn',
    ]);
  });

  it('splits a word longer than a line', () => {
    expect(wrapText('ABCDEFGHIJKLMN ok', 5)).toEqual(['ABCDE', 'FGHIJ', 'KLMN', 'ok']);
  });

  it('gives no line for empty text', () => {
    expect(wrapText('   ', 10)).toEqual([]);
  });
});

describe('DocumentBuilder', () => {
  it('keeps the amount whole and on the first line of a long label', () => {
    const doc = new DocumentBuilder({ paper: 'k57' })
      .pair('Phụ thu hộp giấy mang về cho đơn lớn', '1.250.000')
      .build();
    expect(printDocumentToText(doc)).toBe(
      ['Phụ thu hộp giấy mang  1.250.000', 'về cho đơn lớn', ''].join('\n'),
    );
  });

  it('uses the printer width when it differs from the paper default', () => {
    expect(new DocumentBuilder({ paper: 'k80', charsPerLine: 42 }).width).toBe(42);
    expect(new DocumentBuilder({ paper: 'k80', charsPerLine: 3 }).width).toBe(48);
    expect(new DocumentBuilder({ paper: 'k57', charsPerLine: null }).width).toBe(32);
  });

  it('halves the width of large text', () => {
    const doc = new DocumentBuilder({ paper: 'k57' })
      .text('#045 ĐƠN MANG VỀ NHÀ', { size: 'large' })
      .build();
    expect(doc.blocks).toEqual([
      { type: 'line', text: '#045 ĐƠN MANG VỀ', align: 'left', size: 'large', bold: false },
      { type: 'line', text: 'NHÀ', align: 'left', size: 'large', bold: false },
    ]);
  });

  it('never prints fewer than one copy', () => {
    expect(new DocumentBuilder({ paper: 'k57' }).build(0).copies).toBe(1);
  });
});

describe('pad', () => {
  it('pads on either side', () => {
    expect(pad('đ', 3, 'right')).toBe('  đ');
    expect(pad('đ', 3, 'left')).toBe('đ  ');
  });
});
