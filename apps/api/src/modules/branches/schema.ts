import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';

import { standardColumns, timestamps } from '../../db/columns.js';

import type { DocumentKind } from '@fnb/contract';

/** Receipt header and footer of a branch. */
export interface ReceiptInfo {
  businessName: string | null;
  address: string | null;
  phone: string | null;
  taxCode: string | null;
  footer: string | null;
}

/** Bank account that receives QR transfers. */
export interface BankAccount {
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

/** Branches (CORE-01). Never deleted: a branch is deactivated so its history stays readable. */
export const branches = pgTable('branches', {
  ...standardColumns(),
  /** Invoice number prefix; upper-case, unique. */
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  address: text('address'),
  phone: text('phone'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  isActive: boolean('is_active').notNull().default(true),
});

/**
 * Settings of a branch (CORE-02), one row per branch. Owned by the `branches` module; other
 * modules read them through `BranchesService` and keep their own settings in their own tables.
 */
export const branchSettings = pgTable('branch_settings', {
  branchId: uuid('branch_id')
    .primaryKey()
    .references(() => branches.id, { onDelete: 'cascade' }),
  timezone: text('timezone').notNull(),
  /** Wall-clock `HH:mm` in the branch time zone. */
  openTime: text('open_time').notNull(),
  closeTime: text('close_time').notNull(),
  dayCutoffTime: text('day_cutoff_time').notNull(),
  /** A changed cutoff waits here until the business day in `pending_day_cutoff_from` starts. */
  pendingDayCutoffTime: text('pending_day_cutoff_time'),
  pendingDayCutoffFrom: date('pending_day_cutoff_from', { mode: 'string' }),
  /** Percentages are stored as basis points (1% = 100) so no floating point is involved. */
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  serviceChargeBps: integer('service_charge_bps').notNull().default(0),
  /** POS-15, D-46: cash is rounded up to a multiple of this; 1 = off. */
  cashRoundingStep: integer('cash_rounding_step').notNull().default(1000),
  receipt: jsonb('receipt').$type<ReceiptInfo>().notNull(),
  bankAccount: jsonb('bank_account').$type<BankAccount>(),
  ...timestamps(),
});

/**
 * Running numbers of the documents of each branch (M3-41, D-58): receipts, payments, transfers,
 * pay-ins, pay-outs, cashier sessions, refunds. The row is locked by the increment until the
 * caller's transaction ends, so two documents never get the same number.
 */
export const documentCounters = pgTable(
  'document_counters',
  {
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id),
    kind: text('kind').$type<DocumentKind>().notNull(),
    lastNumber: integer('last_number').notNull().default(0),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.branchId, table.kind] })],
);
