import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import {
  branchId,
  localizedText,
  moneyVnd,
  primaryId,
  softDelete,
  standardColumns,
  timestamps,
  timestamptz,
} from '../../db/columns.js';
import { branches } from '../branches/schema.js';
import { devices } from '../devices/schema.js';
import { media } from '../media/schema.js';

import type {
  CashAccountKind,
  CashCategoryKind,
  CashEntryKind,
  CashSessionStatus,
  DocumentKind,
} from '@fnb/contract';

/**
 * Funds of a branch (CASH-22): one drawer per cashier device, the main safe, bank accounts.
 * Never deleted once used; an unused fund is deactivated.
 */
export const cashAccounts = pgTable(
  'cash_accounts',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    kind: text('kind').$type<CashAccountKind>().notNull(),
    name: text('name').notNull(),
    /** The device whose drawer this is; only for `drawer`. */
    deviceId: uuid('device_id').references(() => devices.id),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    index('cash_accounts_branch_idx').on(table.branchId),
    uniqueIndex('cash_accounts_device_unique').on(table.deviceId),
    check('cash_accounts_kind', sql`${table.kind} in ('drawer', 'safe', 'bank')`),
    check(
      'cash_accounts_drawer_device',
      sql`(${table.kind} = 'drawer') = (${table.deviceId} is not null)`,
    ),
  ],
);

/**
 * Current balance of each fund, kept in the same transaction as every new cash book line
 * (04, rule 7), so reading a balance never sums the whole ledger.
 */
export const cashAccountBalances = pgTable('cash_account_balances', {
  cashAccountId: uuid('cash_account_id')
    .primaryKey()
    .references(() => cashAccounts.id),
  branchId: branchId().references(() => branches.id),
  balance: moneyVnd('balance').notNull().default(0),
  ...timestamps(),
});

/**
 * Categories of receipts and payments, business-wide (CASH-21). Categories with a `code` belong
 * to the system (automatic lines: sales, refunds, tips, pay-in, pay-out, transfers) and cannot be
 * edited.
 */
export const cashCategories = pgTable(
  'cash_categories',
  {
    ...standardColumns(),
    ...softDelete(),
    code: text('code').unique(),
    kind: text('kind').$type<CashCategoryKind>().notNull(),
    name: localizedText('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [check('cash_categories_kind', sql`${table.kind} in ('income', 'expense')`)],
);

/**
 * Cashier sessions (CASH-01 → 10). The id comes from the POS so a session opened offline keeps
 * it. One open session per device. `last_seq` is the outbox number of the device's last command
 * of the session: the session waits in `syncing` until every command up to it has arrived (14).
 */
export const cashSessions = pgTable(
  'cash_sessions',
  {
    id: primaryId(),
    ...timestamps(),
    branchId: branchId().references(() => branches.id),
    /** `CA-<branch code>-<number>` from the branch counter (M3-41); given when the open arrives. */
    code: text('code').notNull().unique(),
    /** `CA-<device code>-<seq>` the device showed until it synced; null when opened online. */
    provisionalCode: text('provisional_code'),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id),
    cashAccountId: uuid('cash_account_id')
      .notNull()
      .references(() => cashAccounts.id),
    status: text('status').$type<CashSessionStatus>().notNull(),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    openedBy: uuid('opened_by').notNull(),
    openedAt: timestamptz('opened_at').notNull(),
    openingFloat: moneyVnd('opening_float').notNull(),
    closedBy: uuid('closed_by'),
    closedAt: timestamptz('closed_at'),
    /** Cash counted at close (CASH-05). */
    countedAmount: moneyVnd('counted_amount'),
    /** Expected cash at close, frozen with the close. */
    expectedAmount: moneyVnd('expected_amount'),
    /** Counted minus expected. */
    difference: moneyVnd('difference'),
    closeNote: text('close_note'),
    lastSeq: integer('last_seq'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamptz('approved_at'),
    approvalNote: text('approval_note'),
    isOffline: boolean('is_offline').notNull().default(false),
  },
  (table) => [
    index('cash_sessions_branch_idx').on(table.branchId, table.businessDate),
    uniqueIndex('cash_sessions_one_open_per_device')
      .on(table.deviceId)
      .where(sql`${table.status} = 'open'`),
    check(
      'cash_sessions_status',
      sql`${table.status} in ('open', 'syncing', 'pending_approval', 'approved')`,
    ),
    check('cash_sessions_opening_float', sql`${table.openingFloat} >= 0`),
  ],
);

/** Cash counted by denomination at close (CASH-05). */
export const cashSessionCounts = pgTable(
  'cash_session_counts',
  {
    branchId: branchId().references(() => branches.id),
    cashSessionId: uuid('cash_session_id')
      .notNull()
      .references(() => cashSessions.id),
    denomination: integer('denomination').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cashSessionId, table.denomination] }),
    check(
      'cash_session_counts_positive',
      sql`${table.denomination} > 0 and ${table.quantity} >= 0`,
    ),
  ],
);

/**
 * The cash book, append-only (CASH-20 → 26, 04 rule 7): one line per movement of a fund, signed
 * (`amount` > 0 in, < 0 out). A mistake is cancelled by a `reversal` line, never edited. A
 * transfer is two lines sharing `voucher_id`.
 */
export const cashEntries = pgTable(
  'cash_entries',
  {
    id: primaryId(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    createdBy: uuid('created_by'),
    branchId: branchId().references(() => branches.id),
    cashAccountId: uuid('cash_account_id')
      .notNull()
      .references(() => cashAccounts.id),
    cashSessionId: uuid('cash_session_id').references(() => cashSessions.id),
    kind: text('kind').$type<CashEntryKind>().notNull(),
    categoryId: uuid('category_id').references(() => cashCategories.id),
    amount: moneyVnd('amount').notNull(),
    /** Groups the lines of one voucher (both sides of a transfer). */
    voucherId: uuid('voucher_id').notNull(),
    /** `payment`, `refund`… and its id, for automatic lines. */
    sourceType: text('source_type'),
    sourceId: uuid('source_id'),
    /** Who paid or received the money (CASH-20). */
    counterparty: text('counterparty'),
    note: text('note'),
    attachmentMediaId: uuid('attachment_media_id').references(() => media.id),
    /** The line a `reversal` cancels. */
    reversesEntryId: uuid('reverses_entry_id'),
    isOffline: boolean('is_offline').notNull().default(false),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
  },
  (table) => [
    index('cash_entries_account_idx').on(table.cashAccountId, table.occurredAt),
    index('cash_entries_session_idx').on(table.cashSessionId),
    index('cash_entries_branch_date_idx').on(table.branchId, table.businessDate),
    index('cash_entries_voucher_idx').on(table.voucherId),
    uniqueIndex('cash_entries_reverses_unique').on(table.reversesEntryId),
    check('cash_entries_amount_not_zero', sql`${table.amount} <> 0`),
  ],
);

/**
 * The code of each voucher of the cash book (M3-41, D-58): receipts, payments and transfers
 * written on Admin, pay-ins and pay-outs of a session. `id` is the `voucher_id` of its lines,
 * so reversal lines show the code of the voucher they cancel. Sales and refunds are not here:
 * their lines show the invoice number or the refund code.
 */
export const cashVouchers = pgTable(
  'cash_vouchers',
  {
    id: primaryId(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    branchId: branchId().references(() => branches.id),
    kind: text('kind')
      .$type<Extract<DocumentKind, 'receipt' | 'payment' | 'transfer' | 'pay_in' | 'pay_out'>>()
      .notNull(),
    code: text('code').notNull().unique(),
    /** Code the device printed before it synced (pay-ins and pay-outs made offline). */
    provisionalCode: text('provisional_code'),
  },
  (table) => [
    index('cash_vouchers_branch_idx').on(table.branchId),
    check(
      'cash_vouchers_kind',
      sql`${table.kind} in ('receipt', 'payment', 'transfer', 'pay_in', 'pay_out')`,
    ),
  ],
);
