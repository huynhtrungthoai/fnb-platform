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

import type {
  Discount,
  OrderEventType,
  OrderItemStatus,
  OrderStatus,
  OrderType,
  PaymentStatus,
  ReasonKind,
} from '@fnb/contract';

/** VAT of one rate on an order (12: "VAT của đơn là tổng theo từng thuế suất"). */
export interface StoredTaxBreakdown {
  ratePercent: number;
  taxableAmount: number;
  amount: number;
}

/**
 * Orders (12). The id comes from the POS (UUID v7), so an order made offline keeps it. Totals are
 * stored as computed by `@fnb/pos-core`; `computed_total` keeps the server's own result when an
 * offline command brought a different one (12, "Kiểm chứng ở server").
 */
export const orders = pgTable(
  'orders',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    /** POS device that created the order. */
    deviceId: uuid('device_id').references(() => devices.id),
    /** Cashier session the order belongs to; null on devices without a drawer or after carry-over. */
    cashSessionId: uuid('cash_session_id'),
    /** `<device code>-<NNNNNN>`, issued by the device (SYNC-06). */
    invoiceNumber: text('invoice_number').notNull(),
    /** Daily call number, given when the order is paid (POS-09). */
    queueNumber: integer('queue_number'),
    /** Device code put before the number when it was issued offline. */
    queuePrefix: text('queue_prefix'),
    orderType: text('order_type').$type<OrderType>().notNull(),
    status: text('status').$type<OrderStatus>().notNull(),
    paymentStatus: text('payment_status').$type<PaymentStatus>().notNull(),
    /** Business day of the branch when the order was made (04, rule 6). */
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    /** Device clock when the order was made. */
    occurredAt: timestamptz('occurred_at').notNull(),
    catalogVersion: integer('catalog_version').notNull(),
    calcVersion: integer('calc_version').notNull(),
    customerName: text('customer_name'),
    customerPhone: text('customer_phone'),
    deliveryAddress: text('delivery_address'),
    guestCount: integer('guest_count'),
    note: text('note'),
    /** POS-11. */
    orderDiscount: jsonb('order_discount').$type<Discount>(),
    orderDiscountReason: text('order_discount_reason'),
    itemsGross: moneyVnd('items_gross').notNull(),
    itemDiscount: moneyVnd('item_discount').notNull(),
    subtotal: moneyVnd('subtotal').notNull(),
    promotionDiscount: moneyVnd('promotion_discount').notNull().default(0),
    orderDiscountAmount: moneyVnd('order_discount_amount').notNull(),
    serviceCharge: moneyVnd('service_charge').notNull(),
    surchargeTotal: moneyVnd('surcharge_total').notNull(),
    taxTotal: moneyVnd('tax_total').notNull(),
    taxes: jsonb('taxes').$type<StoredTaxBreakdown[]>().notNull(),
    /** What the customer owes. Offline: the number the device printed. */
    total: moneyVnd('total').notNull(),
    /** The server's own result; differs from `total` only on flagged offline orders. */
    computedTotal: moneyVnd('computed_total').notNull(),
    /** Received, net of change handed back. */
    paidAmount: moneyVnd('paid_amount').notNull().default(0),
    refundedAmount: moneyVnd('refunded_amount').notNull().default(0),
    tipAmount: moneyVnd('tip_amount').notNull().default(0),
    /** Cash rounding of the payments (12, step 9); kept apart from the total. */
    roundingAmount: moneyVnd('rounding_amount').notNull().default(0),
    /** Made through `/sync/push` rather than online. */
    isOffline: boolean('is_offline').notNull().default(false),
    /** Codes of what went wrong on an offline command; non-empty means "to review" (RPT-34). */
    flags: jsonb('flags').$type<string[]>().notNull().default([]),
    paidAt: timestamptz('paid_at'),
    /**
     * Business day of the payment that settled the order in full: the day its revenue counts
     * (17, "Doanh thu ghi nhận tại thời điểm thanh toán"); reports group by it (M7-01).
     */
    paidBusinessDate: date('paid_business_date', { mode: 'string' }),
    voidedAt: timestamptz('voided_at'),
    voidedBy: uuid('voided_by'),
    voidReason: text('void_reason'),
  },
  (table) => [
    uniqueIndex('orders_invoice_number_unique').on(table.invoiceNumber),
    index('orders_branch_date_idx').on(table.branchId, table.businessDate),
    index('orders_branch_paid_date_idx')
      .on(table.branchId, table.paidBusinessDate)
      .where(sql`${table.paidBusinessDate} is not null`),
    index('orders_session_idx').on(table.cashSessionId),
    index('orders_device_idx').on(table.deviceId, table.status),
    uniqueIndex('orders_queue_number_unique')
      .on(table.branchId, table.businessDate, table.queueNumber)
      .where(sql`${table.queueNumber} is not null and ${table.queuePrefix} is null`),
    check('orders_order_type', sql`${table.orderType} in ('dine_in', 'takeaway', 'delivery')`),
    check(
      'orders_status',
      sql`${table.status} in ('draft', 'sent', 'served', 'completed', 'voided')`,
    ),
    check(
      'orders_payment_status',
      sql`${table.paymentStatus} in ('unpaid', 'partially_paid', 'paid', 'partially_refunded', 'refunded')`,
    ),
    check(
      'orders_money_not_negative',
      sql`${table.total} >= 0 and ${table.paidAmount} >= 0 and ${table.refundedAmount} >= 0 and ${table.tipAmount} >= 0`,
    ),
    check('orders_refund_within_paid', sql`${table.refundedAmount} <= ${table.paidAmount}`),
  ],
);

/**
 * Lines of an order with names and prices as sold (04, rule 8). Line totals come from the
 * calculator and are the base of a partial refund (POS-23). No foreign key to the menu: an
 * offline order may name a product deleted since, and is still accepted (04).
 */
export const orderItems = pgTable(
  'order_items',
  {
    id: primaryId(),
    ...timestamps(),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    name: localizedText('name').notNull(),
    variantName: localizedText('variant_name'),
    unitPrice: moneyVnd('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
    note: text('note'),
    /** Own VAT rate of the product in basis points; null: the branch rate. */
    taxRateBps: integer('tax_rate_bps'),
    discount: jsonb('discount').$type<Discount>(),
    discountReason: text('discount_reason'),
    status: text('status').$type<OrderItemStatus>().notNull(),
    sortOrder: integer('sort_order').notNull(),
    gross: moneyVnd('gross').notNull(),
    itemDiscount: moneyVnd('item_discount').notNull(),
    /** What the customer pays for the line after every discount, with its service charge and VAT. */
    lineTotal: moneyVnd('line_total').notNull(),
    refundedQuantity: integer('refunded_quantity').notNull().default(0),
    refundedAmount: moneyVnd('refunded_amount').notNull().default(0),
    voidedAt: timestamptz('voided_at'),
    voidedBy: uuid('voided_by'),
    voidReason: text('void_reason'),
  },
  (table) => [
    index('order_items_order_idx').on(table.orderId, table.sortOrder),
    check('order_items_quantity', sql`${table.quantity} between 1 and 999`),
    check(
      'order_items_refunded_quantity',
      sql`${table.refundedQuantity} between 0 and ${table.quantity}`,
    ),
    check(
      'order_items_status',
      sql`${table.status} in ('pending', 'sent', 'preparing', 'ready', 'served', 'voided')`,
    ),
  ],
);

/** Options chosen on a line, as sold. */
export const orderItemModifiers = pgTable(
  'order_item_modifiers',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    modifierId: uuid('modifier_id').notNull(),
    groupId: uuid('group_id').notNull(),
    name: localizedText('name').notNull(),
    priceDelta: moneyVnd('price_delta').notNull(),
    quantity: integer('quantity').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [index('order_item_modifiers_item_idx').on(table.orderItemId)],
);

/** Surcharges typed on an order (POS-14). */
export const orderSurcharges = pgTable(
  'order_surcharges',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    amount: moneyVnd('amount').notNull(),
    isTaxable: boolean('is_taxable').notNull(),
    tax: moneyVnd('tax').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [index('order_surcharges_order_idx').on(table.orderId)],
);

/**
 * History of an order, append-only (12). Discounts, voids and refunds name who did it, who
 * approved it and why; the control report reads them (RPT-3x).
 */
export const orderEvents = pgTable(
  'order_events',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    type: text('type').$type<OrderEventType>().notNull(),
    actorUserId: uuid('actor_user_id'),
    approverUserId: uuid('approver_user_id'),
    deviceId: uuid('device_id'),
    reason: text('reason'),
    data: jsonb('data').$type<Record<string, unknown>>(),
    /** Came through `/sync/push`; offline approvals are shown apart (06 section 6). */
    isOffline: boolean('is_offline').notNull().default(false),
    occurredAt: timestamptz('occurred_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('order_events_order_idx').on(table.orderId, table.occurredAt),
    // Control reports read discounts and voids of a branch by type (RPT-30, 31).
    index('order_events_branch_type_idx').on(table.branchId, table.type, table.occurredAt),
  ],
);

/**
 * Reasons offered for voids, discounts and refunds (POS-24). `branch_id` null: every branch.
 * Edited on Admin in M3-29; POS reads them from the snapshot.
 */
export const orderReasons = pgTable(
  'order_reasons',
  {
    ...standardColumns(),
    ...softDelete(),
    branchId: uuid('branch_id').references(() => branches.id),
    kind: text('kind').$type<ReasonKind>().notNull(),
    name: localizedText('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    /** D-68: a refund with this reason gives back to stock what the kitchen had not made. */
    returnsToStock: boolean('returns_to_stock').notNull().default(false),
  },
  (table) => [
    index('order_reasons_kind_idx').on(table.kind, table.sortOrder),
    check('order_reasons_kind', sql`${table.kind} in ('void', 'discount', 'refund')`),
  ],
);

/**
 * Highest invoice number the server received from each device (SYNC-06). A device whose data
 * was wiped takes its counter back from here.
 */
export const invoiceCounters = pgTable('invoice_counters', {
  deviceId: uuid('device_id')
    .primaryKey()
    .references(() => devices.id),
  branchId: branchId().references(() => branches.id),
  lastNumber: integer('last_number').notNull().default(0),
  ...timestamps(),
});

/** Call numbers handed out per branch and business day (POS-09). */
export const queueCounters = pgTable(
  'queue_counters',
  {
    branchId: branchId().references(() => branches.id),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    lastNumber: integer('last_number').notNull().default(0),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.branchId, table.businessDate] })],
);
