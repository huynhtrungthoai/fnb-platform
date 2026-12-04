import { DocumentBuilder } from './layout.js';

import type { PaperSettings, PrintDocument } from './document.js';
import type { PrintText } from './labels.js';
import type { KitchenPriority, KitchenTicketKind, OrderType } from '@fnb/contract';

/** One line of a kitchen ticket, names already in the ticket language. */
export interface KitchenTicketLine {
  quantity: number;
  name: string;
  variantName: string | null;
  modifiers: readonly { name: string; quantity: number }[];
  note: string | null;
}

/** What a kitchen ticket or a void ticket prints (KDS-11, 13; PRINT-25). */
export interface KitchenTicketData {
  kind: KitchenTicketKind;
  stationName: string;
  /** Call number as shown on the bill, for example "045" or "P01-012"; null before one is given. */
  queueNumber: string | null;
  orderType: OrderType;
  /** When the order was paid (order ticket) or the lines were taken back (void ticket). */
  createdAt: string;
  invoiceNumber: string;
  cashierName: string;
  priority: KitchenPriority;
  lines: readonly KitchenTicketLine[];
  /** KDS-14: copies printed again carry "BẢN IN LẠI (lần n)". */
  reprintCount: number;
}

/**
 * The kitchen ticket of one station (PRINT-25): station, call number in large print, order type
 * and time, priority, then each line in large print with its options, and the note in large bold
 * so it is not missed. A void ticket starts with a large "HUỶ" and lists what to stop making.
 * Prices are not printed.
 */
export function buildKitchenTicketDocument(
  data: KitchenTicketData,
  paper: PaperSettings,
  text: PrintText,
  copies = 1,
): PrintDocument {
  const { labels, format } = text;
  const doc = new DocumentBuilder(paper);
  if (data.kind === 'void') {
    doc.text(labels.voidBanner, { align: 'center', size: 'large', bold: true });
    doc.text(labels.voidHint, { align: 'center' });
  }
  doc.text(data.stationName, { align: 'center', bold: true });
  if (data.queueNumber) {
    doc.text(labels.queueNumber(data.queueNumber), { align: 'center', size: 'large', bold: true });
  }
  doc.pair(labels.orderType[data.orderType], format.dateTime(data.createdAt));
  if (data.priority !== 'normal') {
    doc.text(data.priority === 'rush' ? labels.priorityRush : labels.priorityLater, {
      align: 'center',
      size: 'large',
      bold: true,
    });
  }
  if (data.reprintCount > 0) {
    doc.text(labels.reprint(data.reprintCount), { align: 'center', bold: true });
  }
  doc.divider('double');
  for (const line of data.lines) {
    const name = line.variantName ? `${line.name} (${line.variantName})` : line.name;
    doc.text(`${String(line.quantity)} x ${name}`, { size: 'large', bold: true });
    for (const modifier of line.modifiers) {
      const times = modifier.quantity > 1 ? ` x${String(modifier.quantity)}` : '';
      doc.text(`+ ${modifier.name}${times}`, { indent: 2 });
    }
    if (line.note) {
      doc.text(`* ${line.note}`, { size: 'large', bold: true, indent: 1 });
    }
  }
  doc.divider('double');
  doc.text(labels.ticketInvoice(data.invoiceNumber));
  doc.text(labels.cashier(data.cashierName));
  doc.feed(3);
  doc.cut();
  return doc.build(copies);
}
