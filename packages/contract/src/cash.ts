import { z } from 'zod';

/**
 * Kind of a fund of a branch (CASH-22): the cash drawer of one POS device, the main safe, a bank
 * account. Every drawer is tied to one device (14, "Ca, két và thiết bị").
 */
export const cashAccountKindSchema = z.enum(['drawer', 'safe', 'bank']);

/** Kind of a fund. */
export type CashAccountKind = z.infer<typeof cashAccountKindSchema>;

/**
 * State of a cashier session (14):
 * - `open`: selling;
 * - `syncing`: closed on the device, but commands up to its last `seq` have not all arrived;
 * - `pending_approval`: closed and complete, waiting for a manager (CASH-09);
 * - `approved`: locked; late commands become adjustments outside the session.
 */
export const cashSessionStatusSchema = z.enum(['open', 'syncing', 'pending_approval', 'approved']);

/** State of a cashier session. */
export type CashSessionStatus = z.infer<typeof cashSessionStatusSchema>;

/**
 * What a cash book line records (CASH-24). Sales, refunds, tips, pay-ins and pay-outs are written
 * automatically; receipts, payments and transfers come from vouchers (CASH-20, 23); `reversal`
 * cancels a voucher line (CASH-26); `adjustment` is a late command of an approved session (14).
 */
export const cashEntryKindSchema = z.enum([
  'sale',
  'refund',
  'tip',
  'pay_in',
  'pay_out',
  'receipt',
  'payment',
  'transfer_in',
  'transfer_out',
  'reversal',
  'adjustment',
]);

/** What a cash book line records. */
export type CashEntryKind = z.infer<typeof cashEntryKindSchema>;

/** Direction of a cash book category (CASH-21). */
export const cashCategoryKindSchema = z.enum(['income', 'expense']);

/** Direction of a cash book category. */
export type CashCategoryKind = z.infer<typeof cashCategoryKindSchema>;
