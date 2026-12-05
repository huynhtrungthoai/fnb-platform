import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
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
import { orderItems, orders } from '../orders/schema.js';
import { refunds } from '../payments/schema.js';

import type {
  GoodsReceiptStatus,
  RecipeTargetType,
  StockCountStatus,
  StockIssueKind,
  StockIssueReason,
  StockIssueStatus,
  StockMovementKind,
  StockSourceType,
  SupplierPaymentStatus,
} from '@fnb/contract';

/**
 * A stock quantity in the ingredient's base unit: three decimals (16 "Quy tắc nghiệp vụ"),
 * read and written as a number.
 */
const quantity = (name: string) => numeric(name, { precision: 18, scale: 3, mode: 'number' });

/**
 * A cost per base unit: four decimals, the one exception to whole-VND money (04 rule 5). Amounts
 * computed from it are rounded to whole VND.
 */
const unitCost = (name: string) => numeric(name, { precision: 18, scale: 4, mode: 'number' });

/** Signed value of a movement in whole VND. */
const signedMoney = (name: string) => bigint(name, { mode: 'number' });

/** Groups of ingredients (INV-01): meat, bread, sauces… Shared by every branch. */
export const ingredientGroups = pgTable('ingredient_groups', {
  ...standardColumns(),
  ...softDelete(),
  name: localizedText('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

/**
 * Ingredients (INV-01): shared by every branch, like the menu. Stock is counted in the base unit
 * (`base_unit`: g, ml, piece), whose display name is kept in both languages (40 section 4).
 */
export const ingredients = pgTable(
  'ingredients',
  {
    ...standardColumns(),
    /** Short code shown on documents, `NL-001`. */
    code: text('code').notNull(),
    name: localizedText('name').notNull(),
    groupId: uuid('group_id').references(() => ingredientGroups.id),
    baseUnit: localizedText('base_unit').notNull(),
    /** INV-44: below this the stock screens warn. */
    minStock: quantity('min_stock').notNull().default(0),
    note: text('note'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    uniqueIndex('ingredients_code_unique').on(table.code),
    index('ingredients_group_idx').on(table.groupId),
    check('ingredients_min_stock', sql`${table.minStock} >= 0`),
  ],
);

/**
 * Purchase units of an ingredient (INV-02): a box = 24 pieces, a kg = 1,000 g. `factor` is the
 * number of base units in one. Removed units are kept (soft delete) for the receipts naming them.
 */
export const ingredientUnits = pgTable(
  'ingredient_units',
  {
    id: primaryId(),
    ...timestamps(),
    ...softDelete(),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    name: localizedText('name').notNull(),
    factor: quantity('factor').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('ingredient_units_ingredient_idx').on(table.ingredientId, table.sortOrder),
    check('ingredient_units_factor', sql`${table.factor} > 0`),
  ],
);

/**
 * Minimum stock of an ingredient at one branch (INV-44, M6-15): overrides the ingredient's
 * `min_stock`, which stays the default of branches without a row.
 */
export const ingredientBranchMinStocks = pgTable(
  'ingredient_branch_min_stocks',
  {
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    branchId: branchId().references(() => branches.id),
    minStock: quantity('min_stock').notNull(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
    updatedBy: uuid('updated_by'),
  },
  (table) => [
    primaryKey({ columns: [table.ingredientId, table.branchId] }),
    check('ingredient_branch_min_stocks_min_stock', sql`${table.minStock} >= 0`),
  ],
);

/** Suppliers (INV-03), shared by every branch. A supplier's name is a proper name: one text. */
export const suppliers = pgTable('suppliers', {
  ...standardColumns(),
  name: text('name').notNull(),
  contactName: text('contact_name'),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  taxCode: text('tax_code'),
  note: text('note'),
  isActive: boolean('is_active').notNull().default(true),
});

/** Ingredients a supplier usually supplies (INV-03). */
export const supplierIngredients = pgTable(
  'supplier_ingredients',
  {
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
  },
  (table) => [primaryKey({ columns: [table.supplierId, table.ingredientId] })],
);

/** Stock locations (INV-04). Phase 1: one default warehouse per branch, made on first use. */
export const warehouses = pgTable(
  'warehouses',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    name: localizedText('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
  },
  (table) => [
    uniqueIndex('warehouses_branch_default_unique')
      .on(table.branchId)
      .where(sql`${table.isDefault}`),
  ],
);

/**
 * Stock on hand and moving-average cost per warehouse and ingredient (INV-42). A summary of
 * `stock_movements`, changed only together with a new movement, in the same transaction (04 rule 7).
 */
export const stockLevels = pgTable(
  'stock_levels',
  {
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    branchId: branchId().references(() => branches.id),
    /** May go below zero (INV-33). */
    quantity: quantity('quantity').notNull().default(0),
    avgCost: unitCost('avg_cost').notNull().default(0),
    lastMovementAt: timestamptz('last_movement_at'),
    ...timestamps(),
  },
  (table) => [
    primaryKey({ columns: [table.warehouseId, table.ingredientId] }),
    index('stock_levels_branch_idx').on(table.branchId),
    check('stock_levels_avg_cost', sql`${table.avgCost} >= 0`),
  ],
);

/**
 * The stock ledger (16), append-only (trigger of migration 0025): every change of stock is one
 * row with its source document; a wrong row is cancelled by a `reversal` row. `balance_after` and
 * `avg_cost_after` are the warehouse's figures right after the row, in the order rows were written.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    kind: text('kind').$type<StockMovementKind>().notNull(),
    /** Signed, base unit: > 0 in, < 0 out. */
    quantity: quantity('quantity').notNull(),
    unitCost: unitCost('unit_cost').notNull(),
    /** quantity × unit cost, rounded to whole VND. */
    value: signedMoney('value').notNull(),
    balanceAfter: quantity('balance_after').notNull(),
    avgCostAfter: unitCost('avg_cost_after').notNull(),
    /** INV-33: the stock went below zero with this row; shown for review. */
    isNegative: boolean('is_negative').notNull().default(false),
    sourceType: text('source_type').$type<StockSourceType>().notNull(),
    sourceId: uuid('source_id').notNull(),
    /** Line of the source document, when it has lines. */
    sourceLineId: uuid('source_line_id'),
    /** Code shown for the source: `PN-Q1-0012`, an invoice number, `HT-Q1-0003`. */
    sourceCode: text('source_code'),
    reversesMovementId: uuid('reverses_movement_id'),
    note: text('note'),
    /** Business day of the branch when the movement happened (04 rule 6). */
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    createdBy: uuid('created_by'),
  },
  (table) => [
    index('stock_movements_card_idx').on(table.warehouseId, table.ingredientId, table.occurredAt),
    index('stock_movements_source_idx').on(table.sourceType, table.sourceId),
    index('stock_movements_branch_date_idx').on(table.branchId, table.businessDate),
    uniqueIndex('stock_movements_reversed_once')
      .on(table.reversesMovementId)
      .where(sql`${table.reversesMovementId} is not null`),
    check(
      'stock_movements_kind',
      sql`${table.kind} in ('receipt', 'sale', 'issue', 'adjustment', 'refund_return', 'reversal')`,
    ),
    check('stock_movements_quantity', sql`${table.quantity} <> 0`),
    check('stock_movements_unit_cost', sql`${table.unitCost} >= 0`),
  ],
);

/**
 * Recipes (INV-10, 11) in versions: saving makes a new version effective from that moment, so a
 * sale uses the recipe in force when it was made (16). A product's recipe is used for its variants
 * that have none of their own; an option's recipe is added per option chosen. A version with no
 * items means "no recipe" from then on.
 */
export const recipes = pgTable(
  'recipes',
  {
    id: primaryId(),
    ...timestamps(),
    createdBy: uuid('created_by'),
    targetType: text('target_type').$type<RecipeTargetType>().notNull(),
    /** The product, variant or option. No foreign key: a deleted product keeps its history. */
    targetId: uuid('target_id').notNull(),
    /** Product of a product or variant recipe; null for an option's. */
    productId: uuid('product_id'),
    version: integer('version').notNull(),
    effectiveFrom: timestamptz('effective_from').notNull(),
    note: text('note'),
  },
  (table) => [
    uniqueIndex('recipes_target_version_unique').on(
      table.targetType,
      table.targetId,
      table.version,
    ),
    index('recipes_target_idx').on(table.targetType, table.targetId, table.effectiveFrom),
    index('recipes_product_idx').on(table.productId),
    check('recipes_target_type', sql`${table.targetType} in ('product', 'variant', 'modifier')`),
  ],
);

/** Ingredients of a recipe version, in base units, with the waste rate of the line (INV-12). */
export const recipeItems = pgTable(
  'recipe_items',
  {
    id: primaryId(),
    recipeId: uuid('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    quantity: quantity('quantity').notNull(),
    /** INV-12: extra used beyond `quantity`, in percent (2.5 = 2.5 %). */
    wastePercent: numeric('waste_percent', { precision: 5, scale: 2, mode: 'number' })
      .notNull()
      .default(0),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('recipe_items_recipe_idx').on(table.recipeId, table.sortOrder),
    check('recipe_items_quantity', sql`${table.quantity} > 0`),
    check('recipe_items_waste', sql`${table.wastePercent} between 0 and 100`),
  ],
);

/**
 * Goods receipts (INV-20 → 22), coded `PN-<branch>-<number>` when created, drafts included (D-61).
 * Only completing books stock. A deleted draft keeps its number.
 */
export const goodsReceipts = pgTable(
  'goods_receipts',
  {
    ...standardColumns(),
    ...softDelete(),
    branchId: branchId().references(() => branches.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    code: text('code').notNull(),
    supplierId: uuid('supplier_id').references(() => suppliers.id),
    supplierInvoiceNumber: text('supplier_invoice_number'),
    /** Photo of the supplier's invoice (media module). */
    invoiceMediaId: uuid('invoice_media_id'),
    receivedAt: timestamptz('received_at').notNull(),
    status: text('status').$type<GoodsReceiptStatus>().notNull().default('draft'),
    total: moneyVnd('total').notNull().default(0),
    note: text('note'),
    paymentStatus: text('payment_status')
      .$type<SupplierPaymentStatus>()
      .notNull()
      .default('unpaid'),
    /** Fund the supplier was paid from, and the cash book voucher (`PC-…`). */
    paidAccountId: uuid('paid_account_id'),
    cashVoucherId: uuid('cash_voucher_id'),
    paidAt: timestamptz('paid_at'),
    paidBy: uuid('paid_by'),
    completedAt: timestamptz('completed_at'),
    completedBy: uuid('completed_by'),
    reversedAt: timestamptz('reversed_at'),
    reversedBy: uuid('reversed_by'),
    reverseReason: text('reverse_reason'),
  },
  (table) => [
    uniqueIndex('goods_receipts_code_unique').on(table.code),
    index('goods_receipts_branch_idx').on(table.branchId, table.receivedAt),
    index('goods_receipts_supplier_idx').on(table.supplierId),
    check('goods_receipts_status', sql`${table.status} in ('draft', 'completed', 'reversed')`),
    check('goods_receipts_payment_status', sql`${table.paymentStatus} in ('unpaid', 'paid')`),
    check('goods_receipts_total', sql`${table.total} >= 0`),
  ],
);

/** Lines of a goods receipt, in the purchase unit with its factor as typed (INV-20). */
export const goodsReceiptItems = pgTable(
  'goods_receipt_items',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    receiptId: uuid('receipt_id')
      .notNull()
      .references(() => goodsReceipts.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    /** Purchase unit; null: the base unit. */
    unitId: uuid('unit_id').references(() => ingredientUnits.id),
    unitName: localizedText('unit_name').notNull(),
    unitFactor: quantity('unit_factor').notNull(),
    quantity: quantity('quantity').notNull(),
    baseQuantity: quantity('base_quantity').notNull(),
    /** Price of one purchase unit, whole VND. */
    unitPrice: moneyVnd('unit_price').notNull(),
    discount: moneyVnd('discount').notNull().default(0),
    lineTotal: moneyVnd('line_total').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('goods_receipt_items_receipt_idx').on(table.receiptId, table.sortOrder),
    index('goods_receipt_items_ingredient_idx').on(table.ingredientId),
    check(
      'goods_receipt_items_amounts',
      sql`${table.quantity} > 0 and ${table.baseQuantity} > 0 and ${table.unitPrice} >= 0 and ${table.discount} >= 0 and ${table.lineTotal} >= 0`,
    ),
  ],
);

/**
 * Write-offs (`issue`, `XH-…`, INV-23) and adjustments (`adjustment`, `DC-…`, INV-24, 41). Both are
 * booked when created; a stock count closes into one adjustment (`stock_count_id`).
 */
export const stockIssues = pgTable(
  'stock_issues',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    kind: text('kind').$type<StockIssueKind>().notNull(),
    code: text('code').notNull(),
    status: text('status').$type<StockIssueStatus>().notNull().default('completed'),
    /** Write-offs only. */
    reason: text('reason').$type<StockIssueReason>(),
    note: text('note'),
    stockCountId: uuid('stock_count_id'),
    /** Signed value of the lines, whole VND. */
    totalValue: signedMoney('total_value').notNull().default(0),
    occurredAt: timestamptz('occurred_at').notNull(),
    reversedAt: timestamptz('reversed_at'),
    reversedBy: uuid('reversed_by'),
    reverseReason: text('reverse_reason'),
  },
  (table) => [
    uniqueIndex('stock_issues_code_unique').on(table.code),
    index('stock_issues_branch_idx').on(table.branchId, table.occurredAt),
    check('stock_issues_kind', sql`${table.kind} in ('issue', 'adjustment')`),
    check('stock_issues_status', sql`${table.status} in ('completed', 'reversed')`),
    check(
      'stock_issues_reason',
      sql`${table.reason} is null or ${table.reason} in ('damaged', 'expired', 'broken', 'other')`,
    ),
  ],
);

/** Lines of a write-off (quantity out, > 0) or adjustment (signed change), with the cost booked. */
export const stockIssueItems = pgTable(
  'stock_issue_items',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => stockIssues.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    /** Write-off: quantity taken out (> 0). Adjustment: signed change. Base unit. */
    quantity: quantity('quantity').notNull(),
    unitCost: unitCost('unit_cost').notNull().default(0),
    value: signedMoney('value').notNull().default(0),
    note: text('note'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('stock_issue_items_issue_idx').on(table.issueId, table.sortOrder),
    check('stock_issue_items_quantity', sql`${table.quantity} <> 0`),
  ],
);

/** Stock counts (INV-40, 41), `KK-…`: the whole list or some groups of ingredients. */
export const stockCounts = pgTable(
  'stock_counts',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    code: text('code').notNull(),
    status: text('status').$type<StockCountStatus>().notNull().default('open'),
    /** Ingredient groups counted; null: every ingredient. */
    groupIds: jsonb('group_ids').$type<string[]>(),
    note: text('note'),
    closedAt: timestamptz('closed_at'),
    closedBy: uuid('closed_by'),
    /** The `DC-…` adjustment made when closing; null when nothing differed. */
    adjustmentId: uuid('adjustment_id'),
  },
  (table) => [
    uniqueIndex('stock_counts_code_unique').on(table.code),
    index('stock_counts_branch_idx').on(table.branchId, table.createdAt),
    check('stock_counts_status', sql`${table.status} in ('open', 'closed', 'cancelled')`),
  ],
);

/**
 * Lines of a stock count. Each keeps the count and the book quantity at the moment that count was
 * typed (16): closing adjusts by `counted − book`, so sales after the count still apply.
 */
export const stockCountItems = pgTable(
  'stock_count_items',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    countId: uuid('count_id')
      .notNull()
      .references(() => stockCounts.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    bookQuantity: quantity('book_quantity'),
    countedQuantity: quantity('counted_quantity'),
    countedAt: timestamptz('counted_at'),
    countedBy: uuid('counted_by'),
  },
  (table) => [
    uniqueIndex('stock_count_items_unique').on(table.countId, table.ingredientId),
    check(
      'stock_count_items_counted',
      sql`${table.countedQuantity} is null or ${table.countedQuantity} >= 0`,
    ),
  ],
);

/**
 * Stock deducted for a paid order (INV-30). One row per order: the job inserts it first, so a
 * second run of the same order finds it and deducts nothing (16: idempotent by order id).
 */
export const saleDeductions = pgTable('sale_deductions', {
  orderId: uuid('order_id')
    .primaryKey()
    .references(() => orders.id),
  branchId: branchId().references(() => branches.id),
  warehouseId: uuid('warehouse_id')
    .notNull()
    .references(() => warehouses.id),
  /** When the order was paid: the time of its sale movements. */
  occurredAt: timestamptz('occurred_at').notNull(),
  /** Lines sold without any recipe (INV-14), for review. */
  missingRecipeItemIds: jsonb('missing_recipe_item_ids').$type<string[]>().notNull().default([]),
  /** Cost of goods of the order, whole VND (INV-34). */
  totalCost: moneyVnd('total_cost').notNull().default(0),
  processedAt: timestamptz('processed_at').notNull().defaultNow(),
});

/**
 * What each order line used, at the cost of the sale (INV-34): the cost of a line is the sum of
 * its rows. A refund given back to stock reads them (D-59).
 */
export const saleConsumptions = pgTable(
  'sale_consumptions',
  {
    id: primaryId(),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => saleDeductions.orderId),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id),
    /** Used by the whole line (every unit, options and waste included), base unit. */
    quantity: quantity('quantity').notNull(),
    unitCost: unitCost('unit_cost').notNull(),
    value: moneyVnd('value').notNull(),
  },
  (table) => [
    index('sale_consumptions_order_idx').on(table.orderId),
    index('sale_consumptions_item_idx').on(table.orderItemId),
  ],
);

/**
 * Refunds given back to stock (INV-31, D-59, D-68): automatically by the refund reason, and by a
 * manager on Admin for what is left. One row of each kind per refund, so nothing is returned
 * twice; `refunds` of the payments module is never changed.
 */
export const refundStockReturns = pgTable(
  'refund_stock_returns',
  {
    refundId: uuid('refund_id')
      .notNull()
      .references(() => refunds.id),
    /**
     * D-68: true for the return made by the server because of the refund reason (lines the
     * kitchen had not made); false for the manager's "Hoàn kho" (the lines left). Each at most once.
     */
    isAutomatic: boolean('is_automatic').notNull().default(false),
    branchId: branchId().references(() => branches.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    /** Value put back, whole VND. */
    value: moneyVnd('value').notNull().default(0),
    note: text('note'),
    /** Null for an automatic return. */
    returnedBy: uuid('returned_by'),
    returnedAt: timestamptz('returned_at').notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.refundId, table.isAutomatic] })],
);
