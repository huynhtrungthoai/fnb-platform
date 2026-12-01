import { PAPER_SPECS } from './document.js';

import type { PaperSettings, PrintBlock, PrintDocument, TextAlign, TextSize } from './document.js';

/**
 * Code points of a text after NFC. Vietnamese letters are precomposed in NFC, so one code point
 * is one printed character. `Intl.Segmenter` would also handle emoji, but it is missing on some
 * React Native engines and receipts carry no emoji.
 */
function codePoints(text: string): string[] {
  return Array.from(text.normalize('NFC'));
}

/** Characters a text takes on paper. */
export function textWidth(text: string): number {
  return codePoints(text).length;
}

function slice(text: string, start: number, end?: number): string {
  return codePoints(text).slice(start, end).join('');
}

/**
 * Wraps text to `width` characters at spaces; a word longer than a line is split. Never drops
 * a character. An empty text gives no line.
 */
export function wrapText(text: string, width: number): string[] {
  const size = Math.max(width, 1);
  const lines: string[] = [];
  let current = '';
  for (const word of text
    .normalize('NFC')
    .split(/\s+/)
    .filter((part) => part.length > 0)) {
    let rest = word;
    while (textWidth(rest) > size) {
      if (current.length > 0) {
        lines.push(current);
        current = '';
      }
      lines.push(slice(rest, 0, size));
      rest = slice(rest, size);
    }
    if (current.length === 0) {
      current = rest;
    } else if (textWidth(current) + 1 + textWidth(rest) <= size) {
      current = `${current} ${rest}`;
    } else {
      lines.push(current);
      current = rest;
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

/** Pads `text` with spaces to `width`, on the side given by `align`. */
export function pad(text: string, width: number, align: 'left' | 'right'): string {
  const fill = ' '.repeat(Math.max(width - textWidth(text), 0));
  return align === 'left' ? `${text}${fill}` : `${fill}${text}`;
}

/** Options of a text line. */
export interface LineOptions {
  align?: TextAlign;
  size?: TextSize;
  bold?: boolean;
  /** Spaces before every wrapped line. */
  indent?: number;
}

/** A cell of a table row. */
export interface Cell {
  text: string;
  width: number;
  align: 'left' | 'right';
}

/** Builds a `PrintDocument` block by block, laying text out for the paper. */
export class DocumentBuilder {
  readonly width: number;
  private readonly blocks: PrintBlock[] = [];

  constructor(private readonly settings: PaperSettings) {
    const fallback = PAPER_SPECS[settings.paper].charsPerLine;
    const chars = settings.charsPerLine ?? fallback;
    this.width = Number.isSafeInteger(chars) && chars >= 16 ? chars : fallback;
  }

  /** Characters per line at a size. */
  widthAt(size: TextSize): number {
    return size === 'large' ? Math.floor(this.width / 2) : this.width;
  }

  /** Wrapped text; each physical line becomes one block. */
  text(text: string, options: LineOptions = {}): this {
    const size = options.size ?? 'normal';
    const indent = ' '.repeat(options.indent ?? 0);
    for (const line of wrapText(text, this.widthAt(size) - indent.length)) {
      this.blocks.push({
        type: 'line',
        text: `${indent}${line}`,
        align: options.align ?? 'left',
        size,
        bold: options.bold ?? false,
      });
    }
    return this;
  }

  /**
   * A label on the left and a value on the right (an amount). The value never wraps: the label
   * wraps in the space left, and the value sits on its first line.
   */
  pair(label: string, value: string, options: { bold?: boolean; indent?: number } = {}): this {
    const indent = ' '.repeat(options.indent ?? 0);
    const valueWidth = textWidth(value);
    const labelWidth = this.width - valueWidth - 1 - indent.length;
    if (labelWidth < 4) {
      this.text(label, { bold: options.bold, indent: options.indent });
      return this.text(value, { align: 'right', bold: options.bold });
    }
    const [first = '', ...rest] = wrapText(label, labelWidth);
    this.raw(`${indent}${pad(first, labelWidth, 'left')} ${value}`, options.bold);
    for (const line of rest) {
      this.raw(`${indent}${line}`, options.bold);
    }
    return this;
  }

  /**
   * A table row. The first cell wraps (a name); the others are written once on the first line.
   * Widths are expected to add up, with one space between cells, to the paper width.
   */
  row(cells: readonly Cell[], options: { bold?: boolean } = {}): this {
    const [head, ...tail] = cells;
    if (!head) {
      return this;
    }
    const lines = wrapText(head.text, head.width);
    const [first = '', ...rest] = lines.length > 0 ? lines : [''];
    const tailText = tail.map((cell) => pad(cell.text, cell.width, cell.align)).join(' ');
    this.raw(`${pad(first, head.width, head.align)} ${tailText}`.trimEnd(), options.bold);
    for (const line of rest) {
      this.raw(line, options.bold);
    }
    return this;
  }

  divider(style: 'single' | 'double' = 'single'): this {
    this.blocks.push({ type: 'divider', style });
    return this;
  }

  logo(): this {
    this.blocks.push({ type: 'logo' });
    return this;
  }

  qr(data: string): this {
    this.blocks.push({ type: 'qr', data });
    return this;
  }

  feed(lines = 1): this {
    this.blocks.push({ type: 'feed', lines });
    return this;
  }

  cut(): this {
    this.blocks.push({ type: 'cut' });
    return this;
  }

  build(copies = 1): PrintDocument {
    return {
      paper: this.settings.paper,
      charsPerLine: this.width,
      copies: Number.isSafeInteger(copies) && copies >= 1 ? copies : 1,
      blocks: [...this.blocks],
    };
  }

  private raw(text: string, bold = false): void {
    this.blocks.push({ type: 'line', text, align: 'left', size: 'normal', bold });
  }
}
