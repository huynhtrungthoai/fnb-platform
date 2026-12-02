import { PAPER_SPECS } from '@fnb/pos-core';

import type { PrintBlock, PrintDocument } from '@fnb/pos-core';

/** ESC/POS commands used by the renderers (Epson-compatible thermal printers). */
export const ESC_POS = {
  init: [0x1b, 0x40],
  alignLeft: [0x1b, 0x61, 0],
  alignCenter: [0x1b, 0x61, 1],
  alignRight: [0x1b, 0x61, 2],
  boldOn: [0x1b, 0x45, 1],
  boldOff: [0x1b, 0x45, 0],
  sizeNormal: [0x1d, 0x21, 0x00],
  sizeLarge: [0x1d, 0x21, 0x11],
  lineFeed: [0x0a],
  /** Partial cut after feeding the paper past the blade. */
  cut: [0x1d, 0x56, 0x42, 0x00],
  /** PRINT-07: pulse on drawer pin 2 (25 × 2 ms on, 250 × 2 ms off). */
  openDrawer: [0x1b, 0x70, 0x00, 0x19, 0xfa],
} as const;

/** Feeds `lines` lines (`ESC d n`). */
export function feed(lines: number): number[] {
  return [0x1b, 0x64, Math.max(0, Math.min(255, lines))];
}

/**
 * Text for a printer without a Vietnamese code page: accents dropped, `đ` as `d`. The code page
 * of the shop's printer is only known after the hardware spike (TODO(M3-00)); until then text
 * mode is readable everywhere and image mode (the default, D-24) keeps the accents.
 */
export function toPrinterText(text: string): number[] {
  const folded = text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  return Array.from(folded, (char) => {
    const code = char.charCodeAt(0);
    return code >= 0x20 && code < 0x7f ? code : 0x3f;
  });
}

function blockBytes(block: PrintBlock, width: number): number[] {
  switch (block.type) {
    case 'line':
      return [
        ...(block.align === 'center'
          ? ESC_POS.alignCenter
          : block.align === 'right'
            ? ESC_POS.alignRight
            : ESC_POS.alignLeft),
        ...(block.bold ? ESC_POS.boldOn : ESC_POS.boldOff),
        ...(block.size === 'large' ? ESC_POS.sizeLarge : ESC_POS.sizeNormal),
        ...toPrinterText(block.text),
        ...ESC_POS.lineFeed,
        ...ESC_POS.sizeNormal,
        ...ESC_POS.boldOff,
      ];
    case 'divider':
      return [
        ...ESC_POS.alignLeft,
        ...toPrinterText((block.style === 'double' ? '=' : '-').repeat(width)),
        ...ESC_POS.lineFeed,
      ];
    // Logo and QR need the image renderer; text mode leaves them out (18, PRINT-08).
    case 'logo':
    case 'qr':
      return [];
    case 'feed':
      return feed(block.lines);
    case 'cut':
      return [...feed(3), ...ESC_POS.cut];
  }
}

/** PRINT-08 text mode: the document as ESC/POS bytes, every copy one after the other. */
export function renderText(document: PrintDocument): Uint8Array {
  const width = document.charsPerLine || PAPER_SPECS[document.paper].charsPerLine;
  const once = [...ESC_POS.init, ...document.blocks.flatMap((block) => blockBytes(block, width))];
  const copies = Math.max(1, document.copies);
  return Uint8Array.from(Array.from({ length: copies }, () => once).flat());
}

/**
 * Packs an RGBA image into ESC/POS raster bytes (`GS v 0`), one bit per dot, dark pixels
 * printed. Used by the image renderer (PRINT-08 image mode); the image comes from a canvas.
 */
export function rasterCommand(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const bytesPerRow = Math.ceil(width / 8);
  const header = [
    0x1d,
    0x76,
    0x30,
    0x00,
    bytesPerRow & 0xff,
    (bytesPerRow >> 8) & 0xff,
    height & 0xff,
    (height >> 8) & 0xff,
  ];
  const data = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const luminance =
        0.299 * (rgba[offset] ?? 255) +
        0.587 * (rgba[offset + 1] ?? 255) +
        0.114 * (rgba[offset + 2] ?? 255);
      const isInk = (rgba[offset + 3] ?? 0) > 127 && luminance < 128;
      if (isInk) {
        const index = y * bytesPerRow + (x >> 3);
        data[index] = (data[index] ?? 0) | (0x80 >> (x & 7));
      }
    }
  }
  return Uint8Array.from([...header, ...data]);
}
