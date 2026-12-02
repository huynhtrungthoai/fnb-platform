import { PAPER_SPECS } from '@fnb/pos-core';

import { ESC_POS, feed, rasterCommand } from './escpos';

import type { PrintBlock, PrintDocument } from '@fnb/pos-core';

/** Height of one printed line in dots at normal size. */
const LINE_DOTS = 30;

/**
 * PRINT-08 image mode (default, D-24): draws the document on a canvas so Vietnamese accents
 * print on any printer, then sends it as raster bytes, followed by the paper cut. Needs a
 * browser canvas; logo and QR images are drawn as placeholders until M3-32 / M5 bring them.
 */
export function renderRaster(
  document: PrintDocument,
  createCanvas: (width: number, height: number) => OffscreenCanvas | HTMLCanvasElement = (
    width,
    height,
  ) => new OffscreenCanvas(width, height),
): Uint8Array {
  const width = PAPER_SPECS[document.paper].dotsPerLine;
  const chars = document.charsPerLine || PAPER_SPECS[document.paper].charsPerLine;
  const fontSize = Math.floor((width / chars) * 1.9);
  const heightOf = (block: PrintBlock): number => {
    switch (block.type) {
      case 'line':
        return block.size === 'large' ? LINE_DOTS * 2 : LINE_DOTS;
      case 'divider':
        return LINE_DOTS;
      case 'logo':
        return LINE_DOTS * 3;
      case 'qr':
        return width / 2;
      case 'feed':
        return LINE_DOTS * block.lines;
      case 'cut':
        return 0;
    }
  };
  const height = Math.max(
    1,
    document.blocks.reduce((sum, block) => sum + heightOf(block), 0),
  );
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context is not available');
  }
  const draw = context as CanvasRenderingContext2D;
  draw.fillStyle = 'white';
  draw.fillRect(0, 0, width, height);
  draw.fillStyle = 'black';
  draw.textBaseline = 'top';
  let y = 0;
  for (const block of document.blocks) {
    if (block.type === 'line') {
      const size = block.size === 'large' ? fontSize * 2 : fontSize;
      draw.font = `${block.bold ? 'bold ' : ''}${String(size)}px monospace`;
      draw.textAlign = block.align;
      const x = block.align === 'center' ? width / 2 : block.align === 'right' ? width : 0;
      draw.fillText(block.text, x, y);
    } else if (block.type === 'divider') {
      draw.fillRect(0, y + LINE_DOTS / 2, width, block.style === 'double' ? 4 : 2);
    }
    y += heightOf(block);
  }
  const image = draw.getImageData(0, 0, width, height);
  const hasCut = document.blocks.some((block) => block.type === 'cut');
  const once = [
    ...ESC_POS.init,
    ...rasterCommand(image.data, width, height),
    ...(hasCut ? [...feed(3), ...ESC_POS.cut] : []),
  ];
  const copies = Math.max(1, document.copies);
  return Uint8Array.from(Array.from({ length: copies }, () => once).flat());
}
