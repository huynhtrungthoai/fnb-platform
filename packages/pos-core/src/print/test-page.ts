import { DocumentBuilder } from './layout.js';

import type { PaperSettings, PrintDocument } from './document.js';
import type { PrintText } from './labels.js';

/** What the test page prints (PRINT-14). */
export interface TestPageData {
  printerName: string;
  printedAt: string;
  /** Sample QR payload, to check that a phone can scan it. */
  qrData: string;
}

/** A ruler of the line width: `1234567890` repeated, so a cut-off line shows at once. */
export function ruler(width: number): string {
  return Array.from({ length: width }, (_, index) => String((index + 1) % 10)).join('');
}

/**
 * The test page (PRINT-14): Vietnamese with every diacritic, a ruler of the characters per
 * line, large text, logo, QR and the paper cut.
 */
export function buildTestPageDocument(
  data: TestPageData,
  paper: PaperSettings,
  text: PrintText,
): PrintDocument {
  const { labels, format } = text;
  const doc = new DocumentBuilder(paper);
  doc.logo();
  doc.text(labels.testPageTitle, { align: 'center', bold: true });
  doc.text(labels.printer(data.printerName), { align: 'center' });
  doc.text(labels.paper(paper.paper.toUpperCase(), doc.width), { align: 'center' });
  doc.text(format.dateTime(data.printedAt), { align: 'center' });
  doc.divider();
  doc.text(ruler(doc.width));
  doc.divider('double');
  doc.text(labels.testSample);
  doc.text(labels.testSample, { bold: true });
  doc.text(labels.testLarge, { size: 'large', align: 'center' });
  doc.divider();
  doc.qr(data.qrData);
  doc.feed(2);
  doc.cut();
  return doc.build(1);
}
