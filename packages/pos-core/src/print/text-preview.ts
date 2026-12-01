import { pad, textWidth, wrapText } from './layout.js';

import type { PrintBlock, PrintDocument } from './document.js';

function align(text: string, width: number, alignment: 'left' | 'center' | 'right'): string {
  if (alignment === 'center') {
    const left = Math.floor(Math.max(width - textWidth(text), 0) / 2);
    return `${' '.repeat(left)}${text}`;
  }
  return alignment === 'right' ? pad(text, width, 'right') : text;
}

function renderBlock(block: PrintBlock, width: number): string[] {
  switch (block.type) {
    case 'line': {
      // Large text takes two columns per character: shown spaced out.
      const text = block.size === 'large' ? Array.from(block.text).join(' ') : block.text;
      return [align(text, width, block.align).trimEnd()];
    }
    case 'divider':
      return [(block.style === 'double' ? '=' : '-').repeat(width)];
    case 'logo':
      return [align('[LOGO]', width, 'center')];
    case 'qr':
      return wrapText(`[QR ${block.data}]`, width).map((line) => align(line, width, 'center'));
    case 'feed':
      return Array.from({ length: block.lines }, () => '');
    case 'cut':
      return [align('[CUT]', width, 'center')];
  }
}

/**
 * The document as plain text, one paper line per text line: for previews (PRINT-23) and for
 * snapshot tests. Bold is not shown; large text is spaced out to its printed width.
 */
export function printDocumentToText(document: PrintDocument): string {
  const lines = document.blocks.flatMap((block) => renderBlock(block, document.charsPerLine));
  return `${lines.join('\n')}\n`;
}
