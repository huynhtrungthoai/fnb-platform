/** Paper widths of the thermal printers (18, "Khổ giấy"). */
export type PaperSize = 'k57' | 'k80';

/** Printable width of a paper at 203 dpi, and characters per line in font A. */
export const PAPER_SPECS: Record<PaperSize, { dotsPerLine: number; charsPerLine: number }> = {
  k57: { dotsPerLine: 384, charsPerLine: 32 },
  k80: { dotsPerLine: 576, charsPerLine: 48 },
};

/** Normal text, or double width and height (half as many characters per line). */
export type TextSize = 'normal' | 'large';

/** Horizontal alignment of a line. */
export type TextAlign = 'left' | 'center' | 'right';

/**
 * One element of a printed document. Text arrives already laid out: every `line` fits the
 * paper at its size, so renderers never wrap or cut text (18: "Không cắt chữ").
 */
export type PrintBlock =
  | { type: 'line'; text: string; align: TextAlign; size: TextSize; bold: boolean }
  | { type: 'divider'; style: 'single' | 'double' }
  /** The branch logo in black and white; the app supplies the bitmap, scaled to the paper. */
  | { type: 'logo' }
  /** A QR code printed as an image, at least large enough to scan on K57. */
  | { type: 'qr'; data: string }
  | { type: 'feed'; lines: number }
  | { type: 'cut' };

/**
 * What to print, independent of the printer (PRINT-01, D-24). The app turns it into ESC/POS
 * bytes, as an image (default) or as text.
 */
export interface PrintDocument {
  paper: PaperSize;
  /** Characters per line in normal size; a printer may print fewer than the paper default. */
  charsPerLine: number;
  /** Number of copies (PRINT-09, 22). */
  copies: number;
  blocks: PrintBlock[];
}

/** Where a document goes, from the printer settings (`printers.paper`, `chars_per_line`). */
export interface PaperSettings {
  paper: PaperSize;
  /** Defaults to the paper's width in font A. */
  charsPerLine?: number | null;
}
