import { z } from 'zod';

/**
 * Documents that get a human code from a counter of their branch (M3-41, D-58). Order invoice
 * numbers are not here: they stay `<device code>-<6 digits>` (SYNC-06).
 */
export const documentKindSchema = z.enum([
  'receipt',
  'payment',
  'transfer',
  'pay_in',
  'pay_out',
  'cash_session',
  'refund',
  'goods_receipt',
  'stock_issue',
  'stock_adjustment',
  'stock_count',
]);

/** A document that gets a human code. */
export type DocumentKind = z.infer<typeof documentKindSchema>;

/** ASCII prefix of each kind of document (12 "Mã chứng từ"). */
export const DOCUMENT_CODE_PREFIXES = {
  /** Phiếu thu. */
  receipt: 'PT',
  /** Phiếu chi. */
  payment: 'PC',
  /** Chuyển quỹ. */
  transfer: 'CQ',
  /** Nộp tiền vào két trong ca. */
  pay_in: 'NT',
  /** Rút tiền khỏi két trong ca. */
  pay_out: 'RT',
  /** Ca thu ngân. */
  cash_session: 'CA',
  /** Phiếu hoàn tiền. */
  refund: 'HT',
  /** Phiếu nhập kho (D-61). */
  goods_receipt: 'PN',
  /** Phiếu xuất huỷ (D-61). */
  stock_issue: 'XH',
  /** Phiếu điều chỉnh tồn (D-61). */
  stock_adjustment: 'DC',
  /** Phiếu kiểm kê (D-61). */
  stock_count: 'KK',
} as const satisfies Record<DocumentKind, string>;

/** Digits a running number is padded to; larger numbers just get longer. */
export const DOCUMENT_CODE_DIGITS = 4;

/** `<prefix>-<branch code>-<number>`, for example `PT-Q1-0012`. */
export const DOCUMENT_CODE_PATTERN = /^([A-Z]{2})-([A-Z0-9]{2,6})-(\d{4,})$/;

/** Code the server gives a document: `<prefix>-<branch code>-<number>`. */
export function formatDocumentCode(kind: DocumentKind, branchCode: string, number: number): string {
  const digits = String(number).padStart(DOCUMENT_CODE_DIGITS, '0');
  return `${DOCUMENT_CODE_PREFIXES[kind]}-${branchCode}-${digits}`;
}

/**
 * Code a POS shows for a document made on the device until the server gives the real one:
 * `<prefix>-<device code>-<outbox seq>`, for example `HT-Q1-P01-1532`. The outbox number is
 * unique on the device and comes back after a wipe, so no other counter is needed.
 */
export function formatProvisionalCode(kind: DocumentKind, deviceCode: string, seq: number): string {
  const digits = String(seq).padStart(DOCUMENT_CODE_DIGITS, '0');
  return `${DOCUMENT_CODE_PREFIXES[kind]}-${deviceCode}-${digits}`;
}

/** True for a code the server gave (not a provisional one). */
export function isDocumentCode(value: string): boolean {
  return DOCUMENT_CODE_PATTERN.test(value);
}
