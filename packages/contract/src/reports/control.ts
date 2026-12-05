import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import { reportBranchSchema, reportPersonSchema } from './common.js';

/** RPT-30: a discount kept on a paid order of the period. */
export const discountRowSchema = z.object({
  orderId: z.uuid(),
  invoiceNumber: z.string(),
  branch: reportBranchSchema,
  occurredAt: z.iso.datetime(),
  /** On one line, or on the whole order. */
  target: z.enum(['item', 'order']),
  itemName: localizedTextSchema.nullable(),
  amount: z.number().int(),
  actor: reportPersonSchema.nullable(),
  approver: reportPersonSchema.nullable(),
  reason: z.string().nullable(),
  /** Given on a POS without network; approvals offline are shown apart (06 section 6). */
  isOffline: z.boolean(),
});

/** RPT-30 row. */
export type DiscountRow = z.infer<typeof discountRowSchema>;

/** RPT-31: a line or a whole order voided. */
export const voidRowSchema = z.object({
  orderId: z.uuid(),
  invoiceNumber: z.string(),
  branch: reportBranchSchema,
  occurredAt: z.iso.datetime(),
  target: z.enum(['item', 'order']),
  itemName: localizedTextSchema.nullable(),
  quantity: z.number().int(),
  /** Value of the voided line(s) at the sale price. */
  amount: z.number().int(),
  /** True when the kitchen already had it (POS-21 needs `order.void_item`). */
  isAfterKitchen: z.boolean(),
  actor: reportPersonSchema.nullable(),
  approver: reportPersonSchema.nullable(),
  reason: z.string().nullable(),
  isOffline: z.boolean(),
});

/** RPT-31 row. */
export type VoidRow = z.infer<typeof voidRowSchema>;

/** RPT-32: a refund given in the period. */
export const refundRowSchema = z.object({
  refundId: z.uuid(),
  code: z.string(),
  orderId: z.uuid(),
  invoiceNumber: z.string(),
  branch: reportBranchSchema,
  occurredAt: z.iso.datetime(),
  amount: z.number().int(),
  isFull: z.boolean(),
  actor: reportPersonSchema.nullable(),
  approver: reportPersonSchema.nullable(),
  reason: z.string(),
  isOffline: z.boolean(),
  /** D-66 flags (`REFUND_FLAG_CODES`). */
  flags: z.array(z.string()),
});

/** RPT-32 row. */
export type RefundRow = z.infer<typeof refundRowSchema>;

/** RPT-33: a cashier session closed in the period. */
export const cashDifferenceRowSchema = z.object({
  sessionId: z.uuid(),
  code: z.string(),
  branch: reportBranchSchema,
  businessDate: z.iso.date(),
  openedBy: reportPersonSchema,
  closedBy: reportPersonSchema.nullable(),
  closedAt: z.iso.datetime().nullable(),
  expected: z.number().int(),
  counted: z.number().int(),
  /** counted − expected. */
  difference: z.number().int(),
  approvedBy: reportPersonSchema.nullable(),
  note: z.string().nullable(),
});

/** RPT-33 row. */
export type CashDifferenceRow = z.infer<typeof cashDifferenceRowSchema>;

/** Where a flagged record comes from (RPT-34). */
export const flaggedSourceSchema = z.enum(['order', 'refund', 'command']);

/** Where a flagged record comes from. */
export type FlaggedSource = z.infer<typeof flaggedSourceSchema>;

/**
 * RPT-34: what the server accepted from an offline POS but flagged: orders whose pricing differs
 * between POS and server, refunds flagged by D-66 and flagged sync commands.
 */
export const flaggedRowSchema = z.object({
  source: flaggedSourceSchema,
  id: z.uuid(),
  /** Invoice number, refund code, or command type. */
  label: z.string(),
  orderId: z.uuid().nullable(),
  branch: reportBranchSchema,
  occurredAt: z.iso.datetime(),
  actor: reportPersonSchema.nullable(),
  /** Order: total printed by the POS; refund: amount given; command: null. */
  amount: z.number().int().nullable(),
  /** Order: total the server computed; otherwise null. */
  computedAmount: z.number().int().nullable(),
  flags: z.array(z.string()),
});

/** RPT-34 row. */
export type FlaggedRow = z.infer<typeof flaggedRowSchema>;

/** Totals of the control report. */
export const controlTotalsSchema = z.object({
  discount: z.number().int(),
  voided: z.number().int(),
  voidedAfterKitchen: z.number().int(),
  refund: z.number().int(),
  /** Sum of the session differences; shortages and overages cancel out. */
  cashDifference: z.number().int(),
  /** Sum of the shortages only, as a negative number. */
  cashShortage: z.number().int(),
  flaggedCount: z.number().int(),
});

/** Totals of the control report. */
export type ControlTotals = z.infer<typeof controlTotalsSchema>;

/** The control report (RPT-30 → 34), newest first in each list. */
export const controlReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  branches: z.array(reportBranchSchema),
  totals: controlTotalsSchema,
  discounts: z.array(discountRowSchema),
  voids: z.array(voidRowSchema),
  refunds: z.array(refundRowSchema),
  cashDifferences: z.array(cashDifferenceRowSchema),
  flagged: z.array(flaggedRowSchema),
});

/** The control report. */
export type ControlReport = z.infer<typeof controlReportSchema>;
