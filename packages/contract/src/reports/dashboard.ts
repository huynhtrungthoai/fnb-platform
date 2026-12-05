import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import { reportBranchSchema, reportPersonSchema } from './common.js';

/** Key figures of one business day (RPT-01). */
export const dashboardFiguresSchema = z.object({
  net: z.number().int(),
  orderCount: z.number().int(),
  averageOrder: z.number().int(),
  /** Guests typed on the orders; null when no order had a guest count. */
  guestCount: z.number().int().nullable(),
  /** Lines voided after they went to the kitchen (RPT-31). */
  voidedAfterKitchen: z.number().int(),
});

/** Key figures of one business day. */
export type DashboardFigures = z.infer<typeof dashboardFiguresSchema>;

/** A cashier session open now (RPT-04). */
export const dashboardSessionSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  branch: reportBranchSchema,
  openedBy: reportPersonSchema,
  openedAt: z.iso.datetime(),
  /** Money taken in the session so far (every method, without tips and rounding). */
  amount: z.number().int(),
  /** Cash expected in the drawer; null without `cash.view_expected` at the branch. */
  expectedCash: z.number().int().nullable(),
  /** Last time the session's device pushed commands; null if it never did. */
  lastSyncAt: z.iso.datetime().nullable(),
  /** Commands of the device the server refused today. */
  rejectedCount: z.number().int(),
});

/** A cashier session open now. */
export type DashboardSession = z.infer<typeof dashboardSessionSchema>;

/** A best seller of the day. */
export const dashboardTopProductSchema = z.object({
  productId: z.uuid(),
  name: localizedTextSchema,
  quantity: z.number().int(),
});

/** A best seller of the day. */
export type DashboardTopProduct = z.infer<typeof dashboardTopProductSchema>;

/** One branch of the "all branches" dashboard (RPT-03). */
export const dashboardBranchSchema = z.object({
  branch: reportBranchSchema,
  businessDate: z.iso.date(),
  today: dashboardFiguresSchema,
  lastWeek: dashboardFiguresSchema,
});

/** One branch of the dashboard. */
export type DashboardBranch = z.infer<typeof dashboardBranchSchema>;

/**
 * Today at a glance (RPT-01 → 04). "Today" is the current business day of each branch;
 * "yesterday" and "last week" are the day before and the same weekday a week earlier.
 */
export const dashboardSchema = z.object({
  /** Business day of the working branch (the first branch in `all` scope). */
  businessDate: z.iso.date(),
  generatedAt: z.iso.datetime(),
  today: dashboardFiguresSchema,
  yesterday: dashboardFiguresSchema,
  lastWeek: dashboardFiguresSchema,
  /** RPT-02: net revenue by hour of today, branch time zone. */
  hourly: z.array(z.object({ hour: z.number().int(), net: z.number().int() })),
  topProducts: z.array(dashboardTopProductSchema),
  /** RPT-03, one row per branch covered. */
  branches: z.array(dashboardBranchSchema),
  /** RPT-04: orders not paid in full and not voided, and orders in the kitchen. */
  openOrderCount: z.number().int(),
  kitchenOrderCount: z.number().int(),
  sessions: z.array(dashboardSessionSchema),
});

/** Today at a glance. */
export type Dashboard = z.infer<typeof dashboardSchema>;
