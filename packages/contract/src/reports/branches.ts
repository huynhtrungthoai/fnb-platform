import { z } from 'zod';

import { reportBranchSchema } from './common.js';

/** Query of `GET /reports/branches`: one business day. */
export const branchComparisonQuerySchema = z.object({
  date: z.iso.date(),
});

/** Query of `GET /reports/branches`. */
export type BranchComparisonQuery = z.infer<typeof branchComparisonQuerySchema>;

/** Figures of one branch on one business day (RPT-03). */
export const branchComparisonFiguresSchema = z.object({
  net: z.number().int(),
  orderCount: z.number().int(),
  averageOrder: z.number().int(),
  /** Taken in cash, without tips and rounding. */
  cash: z.number().int(),
  /** Taken by every other method. */
  nonCash: z.number().int(),
  discount: z.number().int(),
  /** Lines voided after they went to the kitchen. */
  voidedAfterKitchen: z.number().int(),
  refund: z.number().int(),
  /** Sum of counted − expected of the sessions closed that day. */
  cashDifference: z.number().int(),
});

/** Figures of one branch on one business day. */
export type BranchComparisonFigures = z.infer<typeof branchComparisonFiguresSchema>;

/** State of the branch's day: sessions still open, waiting for sync, a cash difference. */
export const branchDayStateSchema = z.enum(['open', 'syncing', 'difference', 'closed']);

/** State of the branch's day. */
export type BranchDayState = z.infer<typeof branchDayStateSchema>;

/** One branch of the comparison. */
export const branchComparisonRowSchema = z.object({
  branch: reportBranchSchema,
  figures: branchComparisonFiguresSchema,
  /** Net revenue on the same weekday a week earlier. */
  lastWeekNet: z.number().int(),
  state: branchDayStateSchema,
  /** Paid orders with a pricing difference between POS and server (RPT-34). */
  flaggedOrderCount: z.number().int(),
});

/** One branch of the comparison. */
export type BranchComparisonRow = z.infer<typeof branchComparisonRowSchema>;

/**
 * RPT-03 comparison of branches on one business day. Without `report.all_branches` only the
 * working branch is listed (17: no figures of other branches).
 */
export const branchComparisonSchema = z.object({
  date: z.iso.date(),
  rows: z.array(branchComparisonRowSchema),
  total: branchComparisonFiguresSchema,
});

/** RPT-03 comparison of branches. */
export type BranchComparison = z.infer<typeof branchComparisonSchema>;
