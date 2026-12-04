import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import {
  branchId,
  localizedText,
  primaryId,
  softDelete,
  standardColumns,
  timestamps,
  timestamptz,
} from '../../db/columns.js';
import { branches } from '../branches/schema.js';
import { categories, products } from '../catalog/schema.js';
import { devices } from '../devices/schema.js';
import { orderItems, orders } from '../orders/schema.js';

import type {
  KitchenPriority,
  KitchenTicketKind,
  KitchenTicketStatus,
  LocalizedText,
  OrderType,
  StationReceiveMode,
} from '@fnb/contract';

/** An option of a ticket line, as sold (names in both languages, 04 rule 8). */
export interface StoredTicketModifier {
  name: LocalizedText;
  quantity: number;
}

/**
 * Kitchen stations of a branch (KDS-01, 03): hot kitchen, cold kitchen, bar. Each one receives
 * its tickets on a printer, on the kitchen screen, or both (D-63); the screen turns a ticket
 * amber, then red, after the two thresholds (KDS-22). Removing is soft so old tickets keep it.
 */
export const kitchenStations = pgTable(
  'kitchen_stations',
  {
    ...standardColumns(),
    ...softDelete(),
    branchId: branchId().references(() => branches.id),
    name: localizedText('name').notNull(),
    receiveMode: text('receive_mode').$type<StationReceiveMode>().notNull().default('both'),
    /** Minutes after which a ticket shows as nearly late. */
    warnMinutes: integer('warn_minutes').notNull().default(8),
    /** Minutes after which a ticket shows as late (KDS-22). */
    overdueMinutes: integer('overdue_minutes').notNull().default(12),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    index('kitchen_stations_branch_idx').on(table.branchId, table.sortOrder),
    check(
      'kitchen_stations_receive_mode',
      sql`${table.receiveMode} in ('printer', 'screen', 'both')`,
    ),
    check(
      'kitchen_stations_minutes',
      sql`${table.warnMinutes} between 1 and 240 and ${table.overdueMinutes} between 1 and 240 and ${table.warnMinutes} <= ${table.overdueMinutes}`,
    ),
  ],
);

/**
 * Routing of the branch (KDS-02): a category sends its products to a station; a product may
 * override it. One row targets either a category or a product, never both; each target has at
 * most one station per branch. A product with no route, own or through its category or parent
 * category, is not sent to any station (bottled drinks).
 */
export const kitchenRoutes = pgTable(
  'kitchen_routes',
  {
    id: primaryId(),
    ...timestamps(),
    branchId: branchId().references(() => branches.id),
    stationId: uuid('station_id')
      .notNull()
      .references(() => kitchenStations.id),
    categoryId: uuid('category_id').references(() => categories.id),
    productId: uuid('product_id').references(() => products.id),
  },
  (table) => [
    uniqueIndex('kitchen_routes_category_unique')
      .on(table.branchId, table.categoryId)
      .where(sql`${table.categoryId} is not null`),
    uniqueIndex('kitchen_routes_product_unique')
      .on(table.branchId, table.productId)
      .where(sql`${table.productId} is not null`),
    index('kitchen_routes_station_idx').on(table.stationId),
    check(
      'kitchen_routes_one_target',
      sql`num_nonnulls(${table.categoryId}, ${table.productId}) = 1`,
    ),
  ],
);

/**
 * Kitchen tickets (KDS-10 → 14): what one station makes for one paid order, or a void ticket
 * for lines it already received. The id may come from the POS that printed it, so the printed
 * ticket and the screen show the same one. Call number and order type are copied at sending.
 */
export const kitchenTickets = pgTable(
  'kitchen_tickets',
  {
    id: primaryId(),
    ...timestamps(),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    stationId: uuid('station_id')
      .notNull()
      .references(() => kitchenStations.id),
    kind: text('kind').$type<KitchenTicketKind>().notNull(),
    /** Ticket of the lines a void ticket cancels. */
    voidsTicketId: uuid('voids_ticket_id'),
    status: text('status').$type<KitchenTicketStatus>().notNull(),
    priority: text('priority').$type<KitchenPriority>().notNull().default('normal'),
    queueNumber: integer('queue_number'),
    /** Device prefix of a number given offline (POS-09). */
    queuePrefix: text('queue_prefix'),
    orderType: text('order_type').$type<OrderType>().notNull(),
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    /** When the order was paid on the device; the screen counts the waiting time from here. */
    sentAt: timestamptz('sent_at').notNull(),
    startedAt: timestamptz('started_at'),
    doneAt: timestamptz('done_at'),
    doneBy: uuid('done_by'),
    /** Device that took the payment and printed the ticket. */
    deviceId: uuid('device_id').references(() => devices.id),
    createdBy: uuid('created_by'),
  },
  (table) => [
    index('kitchen_tickets_board_idx').on(table.branchId, table.status, table.sentAt),
    index('kitchen_tickets_station_idx').on(table.stationId, table.sentAt),
    index('kitchen_tickets_order_idx').on(table.orderId),
    check('kitchen_tickets_kind', sql`${table.kind} in ('order', 'void')`),
    check(
      'kitchen_tickets_status',
      sql`${table.status} in ('waiting', 'preparing', 'done', 'cancelled')`,
    ),
    check('kitchen_tickets_priority', sql`${table.priority} in ('normal', 'rush', 'later')`),
  ],
);

/**
 * Lines of a ticket with names as sold. `cancelled_quantity` grows when a refund takes back part
 * of a line before the kitchen finished it (KDS-13); the line is `cancelled` once all of it is.
 */
export const kitchenTicketItems = pgTable(
  'kitchen_ticket_items',
  {
    id: primaryId(),
    ...timestamps(),
    branchId: branchId().references(() => branches.id),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => kitchenTickets.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id),
    productId: uuid('product_id').notNull(),
    name: localizedText('name').notNull(),
    variantName: localizedText('variant_name'),
    modifiers: jsonb('modifiers').$type<StoredTicketModifier[]>().notNull().default([]),
    note: text('note'),
    quantity: integer('quantity').notNull(),
    cancelledQuantity: integer('cancelled_quantity').notNull().default(0),
    status: text('status').$type<KitchenTicketStatus>().notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    index('kitchen_ticket_items_ticket_idx').on(table.ticketId, table.sortOrder),
    index('kitchen_ticket_items_order_item_idx').on(table.orderItemId),
    check('kitchen_ticket_items_quantity', sql`${table.quantity} between 1 and 999`),
    check(
      'kitchen_ticket_items_cancelled',
      sql`${table.cancelledQuantity} between 0 and ${table.quantity}`,
    ),
    check(
      'kitchen_ticket_items_status',
      sql`${table.status} in ('waiting', 'preparing', 'done', 'cancelled')`,
    ),
  ],
);
