import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';

import { branchId, moneyVnd, primaryId, timestamps, timestamptz } from '../../db/columns.js';
import { branches } from '../branches/schema.js';
import { cashAccounts, cashSessions } from '../cash/schema.js';
import { devices } from '../devices/schema.js';
import { orderItems, orders } from '../orders/schema.js';

import type { PaymentMethod } from '@fnb/contract';

/**
 * Which methods a branch takes and the fund each one is booked to (PAY-02). No row: the method
 * is on and goes to the default fund of its kind (drawer for cash, the branch's bank account for
 * the rest). Edited on Admin in M3-29.
 */
export const branchPaymentMethods = pgTable(
  'branch_payment_methods',
  {
    branchId: branchId().references(() => branches.id),
    method: text('method').$type<PaymentMethod>().notNull(),
    isEnabled: boolean('is_enabled').notNull().default(true),
    cashAccountId: uuid('cash_account_id').references(() => cashAccounts.id),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.branchId, table.method] })],
);

/**
 * Money received for an order (PAY-01 → 05). The id comes from the POS. `amount` is what counts
 * towards the order; cash handed back is `change_amount`; the tip is kept apart from revenue.
 */
export const payments = pgTable(
  'payments',
  {
    id: primaryId(),
    ...timestamps(),
    createdBy: uuid('created_by'),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    deviceId: uuid('device_id').references(() => devices.id),
    /** Session of the device that took the money ("Phải có ca thu ngân đang mở"). */
    cashSessionId: uuid('cash_session_id').references(() => cashSessions.id),
    method: text('method').$type<PaymentMethod>().notNull(),
    amount: moneyVnd('amount').notNull(),
    /** Cash handed over by the customer (POS-30). */
    tendered: moneyVnd('tendered'),
    changeAmount: moneyVnd('change_amount').notNull().default(0),
    tipAmount: moneyVnd('tip_amount').notNull().default(0),
    roundingAmount: moneyVnd('rounding_amount').notNull().default(0),
    /** Card slip, transfer note… */
    reference: text('reference'),
    /** A transfer recorded by hand, not yet matched with the bank (15: offline). */
    isUnreconciled: boolean('is_unreconciled').notNull().default(false),
    isOffline: boolean('is_offline').notNull().default(false),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
  },
  (table) => [
    index('payments_order_idx').on(table.orderId),
    index('payments_session_idx').on(table.cashSessionId),
    index('payments_branch_date_idx').on(table.branchId, table.businessDate),
    check(
      'payments_method',
      sql`${table.method} in ('cash', 'qr', 'bank_transfer', 'card', 'ewallet', 'other')`,
    ),
    check(
      'payments_money_not_negative',
      sql`${table.amount} > 0 and ${table.changeAmount} >= 0 and ${table.tipAmount} >= 0`,
    ),
  ],
);

/**
 * Money given back on a paid order (POS-23, PAY-20, 22). Phase 1 gives refunds back in cash from
 * the drawer of an open session; transfer refunds (PAY-21) come with M5.
 */
export const refunds = pgTable(
  'refunds',
  {
    id: primaryId(),
    ...timestamps(),
    createdBy: uuid('created_by'),
    branchId: branchId().references(() => branches.id),
    /** `HT-<branch code>-<number>` from the branch counter (M3-41). */
    code: text('code').notNull().unique(),
    /** `HT-<device code>-<seq>` the device printed before it synced. */
    provisionalCode: text('provisional_code'),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    deviceId: uuid('device_id').references(() => devices.id),
    cashSessionId: uuid('cash_session_id').references(() => cashSessions.id),
    method: text('method').$type<PaymentMethod>().notNull(),
    amount: moneyVnd('amount').notNull(),
    /** True for a full refund of what was left. */
    isFull: boolean('is_full').notNull(),
    reason: text('reason').notNull(),
    reasonId: uuid('reason_id'),
    /** POS-23: put the stock back (applied by inventory in M6). */
    returnToStock: boolean('return_to_stock').notNull().default(false),
    approvedBy: uuid('approved_by'),
    isOffline: boolean('is_offline').notNull().default(false),
    /** D-66: flags to check (`REFUND_FLAG_CODES`), set when the refund is recorded. */
    flags: jsonb('flags').$type<string[]>().notNull().default([]),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
  },
  (table) => [
    index('refunds_order_idx').on(table.orderId),
    index('refunds_branch_date_idx').on(table.branchId, table.businessDate),
    check('refunds_amount_positive', sql`${table.amount} > 0`),
  ],
);

/** Lines of a partial refund: how many of a line and how much (PAY-22). */
export const refundItems = pgTable(
  'refund_items',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    refundId: uuid('refund_id')
      .notNull()
      .references(() => refunds.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id),
    quantity: integer('quantity').notNull(),
    amount: moneyVnd('amount').notNull(),
  },
  (table) => [
    index('refund_items_refund_idx').on(table.refundId),
    check('refund_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);
