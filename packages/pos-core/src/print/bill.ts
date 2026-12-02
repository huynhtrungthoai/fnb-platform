import { multiplyVnd, sumVnd } from '@fnb/utils';

import { DocumentBuilder, textWidth } from './layout.js';

import type { OrderTotals } from '../totals/totals.js';
import type { PaperSettings, PrintDocument } from './document.js';
import type { PrintText } from './labels.js';
import type { LocalizedText, OrderLine, OrderType, Surcharge } from '@fnb/contract';

/** Language of catalog names on a receipt (PRINT-22); customer receipts use `vi` (D-39). */
export type PrintLanguage = 'vi' | 'en' | 'both';

/** Blocks a branch turns on or off (PRINT-21). */
export interface ReceiptBlocks {
  logo: boolean;
  storeInfo: boolean;
  taxCode: boolean;
  /** Off by default: prices include tax (D-28). */
  vat: boolean;
  queueNumber: boolean;
  wifi: boolean;
  /** Printed on the provisional bill only. */
  transferQr: boolean;
  greeting: boolean;
}

/** Size of the item lines and the total (PRINT-22). */
export type PrintFontSize = 'normal' | 'large';

/** The branch's settings of the bill template (`print_templates`, configured in M3-32). */
export interface ReceiptTemplate {
  blocks: ReceiptBlocks;
  greeting: LocalizedText | null;
  wifi: string | null;
  language: PrintLanguage;
  copies: number;
  /** `large` prints item names and the total double width, one item per block (PRINT-22). */
  fontSize?: PrintFontSize;
}

/** The bill template as the mockup ships it. */
export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplate = {
  blocks: {
    logo: true,
    storeInfo: true,
    taxCode: false,
    vat: false,
    queueNumber: true,
    wifi: true,
    transferQr: false,
    greeting: true,
  },
  greeting: null,
  wifi: null,
  language: 'vi',
  copies: 1,
  fontSize: 'normal',
};

/** Store details at the top of receipts (branch settings, `receipt`). */
export interface StoreInfo {
  name: string;
  address: string | null;
  phone: string | null;
  taxCode: string | null;
}

/** A payment shown on the bill. */
export interface BillPayment {
  /** Name of the method, as configured (data, not a label). */
  method: string;
  amount: number;
}

/** What a bill or provisional bill prints. */
export interface BillData {
  /** `provisional` is printed before payment (POS-32). */
  kind: 'bill' | 'provisional';
  store: StoreInfo;
  invoiceNumber: string | null;
  queueNumber: string | null;
  orderType: OrderType;
  cashierName: string;
  createdAt: string;
  lines: readonly OrderLine[];
  surcharges: readonly Surcharge[];
  totals: OrderTotals;
  payments: readonly BillPayment[];
  cashReceived: number | null;
  change: number | null;
  /** Cash rounding (`rounding_amount`), 0 when none. */
  roundingAmount: number;
  /** Tips given with the payments (PAY-05), outside the total; 0 when none. */
  tipAmount?: number;
  /** 0 for the first print; reprints are marked (PRINT-24). */
  reprintCount: number;
  /** Transfer QR payload for the provisional bill. */
  transferQr: string | null;
}

/** Name of catalog data in the print language. */
export function pickNames(text: LocalizedText, language: PrintLanguage): string[] {
  switch (language) {
    case 'vi':
      return [text.vi];
    case 'en':
      return [text.en ?? text.vi];
    case 'both':
      return text.en && text.en !== text.vi ? [text.vi, text.en] : [text.vi];
  }
}

function lineTitle(line: OrderLine, language: PrintLanguage): string[] {
  const names = pickNames(line.name, language);
  const variants = line.variantName ? pickNames(line.variantName, language) : [];
  return names.map((name, index) => {
    const variant = variants[index] ?? variants[0];
    return variant ? `${name} (${variant})` : name;
  });
}

function writeItems(
  doc: DocumentBuilder,
  data: BillData,
  template: ReceiptTemplate,
  text: PrintText,
) {
  const { labels, format } = text;
  const totalsById = new Map(data.totals.lines.map((line) => [line.lineId, line]));
  const items = data.lines
    .filter((line) => line.status !== 'voided')
    .map((line) => {
      const totals = totalsById.get(line.id);
      const unit = sumVnd([
        line.unitPrice,
        ...line.modifiers.map((modifier) => multiplyVnd(modifier.priceDelta, modifier.quantity)),
      ]);
      return {
        line,
        titles: lineTitle(line, template.language),
        quantity: String(line.quantity),
        unit: format.money(unit),
        amount: format.money(totals?.gross ?? 0),
        discount: totals?.itemDiscount ?? 0,
      };
    });

  // K80 (and wider custom widths) use four columns; K57 puts quantity and amount under the name.
  const quantityWidth = Math.max(
    textWidth(labels.columnQuantity),
    ...items.map((item) => textWidth(item.quantity)),
  );
  const unitWidth = Math.max(
    textWidth(labels.columnPrice),
    ...items.map((item) => textWidth(item.unit)),
  );
  const amountWidth = Math.max(
    textWidth(labels.columnAmount),
    ...items.map((item) => textWidth(item.amount)),
  );
  const nameWidth = doc.width - quantityWidth - unitWidth - amountWidth - 3;
  const isLarge = template.fontSize === 'large';
  // Large print does not fit four columns: every paper uses the K57 layout then.
  const isTable = !isLarge && doc.width >= 40 && nameWidth >= 12;

  if (isTable) {
    doc.row(
      [
        { text: labels.columnItem, width: nameWidth, align: 'left' },
        { text: labels.columnQuantity, width: quantityWidth, align: 'right' },
        { text: labels.columnPrice, width: unitWidth, align: 'right' },
        { text: labels.columnAmount, width: amountWidth, align: 'right' },
      ],
      { bold: true },
    );
    doc.divider();
  }

  for (const item of items) {
    const [first = '', ...others] = item.titles;
    if (isTable) {
      doc.row([
        { text: first, width: nameWidth, align: 'left' },
        { text: item.quantity, width: quantityWidth, align: 'right' },
        { text: item.unit, width: unitWidth, align: 'right' },
        { text: item.amount, width: amountWidth, align: 'right' },
      ]);
    } else {
      doc.text(first, isLarge ? { size: 'large', bold: true } : {});
    }
    for (const other of others) {
      doc.text(other, { indent: 2 });
    }
    for (const modifier of item.line.modifiers) {
      for (const name of pickNames(modifier.name, template.language)) {
        doc.text(modifier.quantity > 1 ? `+ ${name} x${modifier.quantity}` : `+ ${name}`, {
          indent: 2,
        });
      }
    }
    if (item.line.note) {
      doc.text(`* ${item.line.note}`, { indent: 2 });
    }
    if (!isTable) {
      doc.pair(`${item.quantity} x ${item.unit}`, item.amount, { indent: 2 });
    }
    if (item.discount > 0) {
      doc.pair(labels.itemDiscount, format.money(-item.discount), { indent: 2 });
    }
  }
}

function writeTotals(
  doc: DocumentBuilder,
  data: BillData,
  template: ReceiptTemplate,
  text: PrintText,
) {
  const { labels, format } = text;
  const { totals } = data;
  const discount = totals.itemDiscount + totals.promotionDiscount + totals.orderDiscount;
  doc.pair(labels.subtotal, format.money(totals.itemsGross));
  if (discount > 0) {
    doc.pair(labels.discount, format.money(-discount));
  }
  if (totals.serviceCharge > 0) {
    doc.pair(labels.serviceCharge, format.money(totals.serviceCharge));
  }
  for (const surcharge of data.surcharges) {
    doc.pair(surcharge.label, format.money(surcharge.amount));
  }
  if (template.blocks.vat) {
    for (const tax of totals.taxes) {
      doc.pair(labels.vat(format.number(tax.ratePercent)), format.money(tax.amount));
    }
  }
  if (template.fontSize === 'large') {
    doc.text(labels.total, { bold: true });
    doc.text(format.money(totals.total), { align: 'right', size: 'large', bold: true });
  } else {
    doc.pair(labels.total, format.money(totals.total), { bold: true });
  }
}

function writePayments(doc: DocumentBuilder, data: BillData, text: PrintText) {
  const { labels, format } = text;
  if (data.roundingAmount !== 0) {
    doc.pair(labels.rounding, format.money(data.roundingAmount));
  }
  for (const payment of data.payments) {
    doc.pair(payment.method, format.money(payment.amount));
  }
  const tip = data.tipAmount ?? 0;
  if (tip > 0) {
    doc.pair(labels.tip, format.money(tip));
  }
  if (data.cashReceived !== null) {
    doc.pair(labels.cashReceived, format.money(data.cashReceived));
  }
  if (data.change !== null) {
    doc.pair(labels.change, format.money(data.change));
  }
}

/** Writes the store header shared by every receipt. */
export function writeStoreHeader(
  doc: DocumentBuilder,
  store: StoreInfo,
  blocks: Pick<ReceiptBlocks, 'logo' | 'storeInfo' | 'taxCode'>,
  text: PrintText,
): void {
  if (blocks.logo) {
    doc.logo();
  }
  if (blocks.storeInfo) {
    doc.text(store.name, { align: 'center', bold: true });
    for (const detail of [store.address, store.phone]) {
      if (detail) {
        doc.text(detail, { align: 'center' });
      }
    }
  }
  if (blocks.taxCode && store.taxCode) {
    doc.text(text.labels.taxCode(store.taxCode), { align: 'center' });
  }
}

/**
 * The payment bill or the provisional bill (PRINT-02, PRINT-20, PRINT-24; mockup
 * `admin-print-templates`). Laid out for K57 (name, then quantity × price and amount) or K80
 * (four columns); amounts never wrap.
 */
export function buildBillDocument(
  data: BillData,
  paper: PaperSettings,
  text: PrintText,
  template: ReceiptTemplate = DEFAULT_RECEIPT_TEMPLATE,
): PrintDocument {
  const { labels, format } = text;
  const { blocks } = template;
  const doc = new DocumentBuilder(paper);

  writeStoreHeader(doc, data.store, blocks, text);
  doc.feed();
  doc.text(data.kind === 'bill' ? labels.billTitle : labels.provisionalTitle, {
    align: 'center',
    bold: true,
  });
  if (data.reprintCount > 0) {
    doc.text(labels.reprint(data.reprintCount), { align: 'center', bold: true });
  }
  if (blocks.queueNumber && data.queueNumber) {
    doc.text(labels.queueNumber(data.queueNumber), { align: 'center', size: 'large', bold: true });
  }
  doc.pair(data.invoiceNumber ?? '', format.dateTime(data.createdAt));
  doc.text(labels.cashier(data.cashierName));
  doc.text(labels.orderType[data.orderType]);
  doc.divider();
  writeItems(doc, data, template, text);
  doc.divider();
  writeTotals(doc, data, template, text);
  if (data.kind === 'bill') {
    writePayments(doc, data, text);
  }
  if (data.kind === 'provisional' && blocks.transferQr && data.transferQr) {
    doc.feed();
    doc.text(labels.scanToPay, { align: 'center' });
    doc.qr(data.transferQr);
  }
  doc.divider();
  if (blocks.wifi && template.wifi) {
    doc.text(labels.wifi(template.wifi), { align: 'center' });
  }
  if (blocks.greeting && template.greeting) {
    for (const greeting of pickNames(template.greeting, template.language)) {
      doc.text(greeting, { align: 'center' });
    }
  }
  doc.feed(2);
  doc.cut();
  return doc.build(template.copies);
}
