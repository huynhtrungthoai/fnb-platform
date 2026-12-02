import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import {
  localizedText,
  moneyVnd,
  softDelete,
  standardColumns,
  timestamps,
  timestamptz,
} from '../../db/columns.js';
import { branches } from '../branches/schema.js';
import { media } from '../media/schema.js';

import type { CategoryColor, ProductKind } from '@fnb/contract';
import type { SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/**
 * Search text of a bilingual name (11, 40 section 4.1): both languages, lower-case, without
 * Vietnamese accents. `fnb_search_text` is created in migration 0010 (immutable, so it can feed
 * a generated column); the trigram index makes `ILIKE '%…%'` fast.
 */
const nameSearch = (name: AnyPgColumn): SQL => sql`fnb_search_text(${name})`;

/**
 * Menu categories, business-wide (MENU-01 → 03). One level of sub-categories: a child's parent
 * has no parent itself (checked in the service). Each channel can hide a category (TD1).
 */
export const categories = pgTable(
  'categories',
  {
    ...standardColumns(),
    ...softDelete(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id),
    name: localizedText('name').notNull(),
    nameSearch: text('name_search')
      .notNull()
      .generatedAlwaysAs((): SQL => nameSearch(categories.name)),
    imageMediaId: uuid('image_media_id').references(() => media.id),
    /** Key of a category colour (`CATEGORY_COLORS`), never a colour value. */
    color: text('color').$type<CategoryColor>(),
    sortOrder: integer('sort_order').notNull().default(0),
    showOnPos: boolean('show_on_pos').notNull().default(true),
    /** Shown on the customer channels (web, app, Zalo). */
    showOnline: boolean('show_online').notNull().default(true),
  },
  (table) => [
    index('categories_parent_sort_idx').on(table.parentId, table.sortOrder),
    index('categories_name_search_idx').using('gin', table.nameSearch.op('gin_trgm_ops')),
    check('categories_not_own_parent', sql`${table.parentId} <> ${table.id}`),
  ],
);

/**
 * Products, business-wide (MENU-10 → 16). `price` is the shared price of a product without
 * variants; with variants each variant carries its price. An `open_price` product has no price:
 * the cashier types it at sale. `is_active = false` stops selling for good (MENU-15); a deleted
 * product keeps its row for old orders (soft delete).
 */
export const products = pgTable(
  'products',
  {
    ...standardColumns(),
    ...softDelete(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    sku: text('sku'),
    name: localizedText('name').notNull(),
    nameSearch: text('name_search')
      .notNull()
      .generatedAlwaysAs((): SQL => nameSearch(products.name)),
    description: localizedText('description'),
    imageMediaId: uuid('image_media_id').references(() => media.id),
    kind: text('kind').$type<ProductKind>().notNull().default('standard'),
    price: moneyVnd('price'),
    /** Sales unit (cái, ly, phần), in both languages. */
    unit: localizedText('unit'),
    /** Basis points; null uses the branch's rate (MENU-14). */
    taxRateBps: integer('tax_rate_bps'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    uniqueIndex('products_sku_unique')
      .on(table.sku)
      .where(sql`${table.deletedAt} is null and ${table.sku} is not null`),
    index('products_category_sort_idx').on(table.categoryId, table.sortOrder),
    index('products_name_search_idx').using('gin', table.nameSearch.op('gin_trgm_ops')),
    check('products_kind', sql`${table.kind} in ('standard', 'open_price', 'addon')`),
    check('products_price_not_negative', sql`${table.price} is null or ${table.price} >= 0`),
    check(
      'products_tax_rate',
      sql`${table.taxRateBps} is null or ${table.taxRateBps} between 0 and 10000`,
    ),
  ],
);

/** Variants of a product, each with its own price (MENU-11). */
export const productVariants = pgTable(
  'product_variants',
  {
    ...standardColumns(),
    ...softDelete(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    name: localizedText('name').notNull(),
    sku: text('sku'),
    price: moneyVnd('price').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('product_variants_product_idx').on(table.productId, table.sortOrder),
    uniqueIndex('product_variants_sku_unique')
      .on(table.sku)
      .where(sql`${table.deletedAt} is null and ${table.sku} is not null`),
    uniqueIndex('product_variants_one_default')
      .on(table.productId)
      .where(sql`${table.deletedAt} is null and ${table.isDefault}`),
    check('product_variants_price_not_negative', sql`${table.price} >= 0`),
  ],
);

/**
 * Modifier groups (MENU-20): "required, pick 1" is `min_select = 1, max_select = 1`. Required
 * means `min_select >= 1`; there is no separate flag to disagree with it. `max_repeat > 1` lets
 * one option be picked several times, "extra cheese x2" (MENU-22, mockup TD2).
 */
export const modifierGroups = pgTable(
  'modifier_groups',
  {
    ...standardColumns(),
    ...softDelete(),
    name: localizedText('name').notNull(),
    nameSearch: text('name_search')
      .notNull()
      .generatedAlwaysAs((): SQL => nameSearch(modifierGroups.name)),
    minSelect: integer('min_select').notNull().default(0),
    maxSelect: integer('max_select').notNull().default(1),
    maxRepeat: integer('max_repeat').notNull().default(1),
  },
  (table) => [
    index('modifier_groups_name_search_idx').using('gin', table.nameSearch.op('gin_trgm_ops')),
    check(
      'modifier_groups_select_range',
      sql`${table.minSelect} >= 0 and ${table.maxSelect} >= 1 and ${table.minSelect} <= ${table.maxSelect}`,
    ),
    check('modifier_groups_max_repeat', sql`${table.maxRepeat} between 1 and 10`),
  ],
);

/** Options of a modifier group (MENU-21). */
export const modifiers = pgTable(
  'modifiers',
  {
    ...standardColumns(),
    ...softDelete(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => modifierGroups.id),
    name: localizedText('name').notNull(),
    priceDelta: moneyVnd('price_delta').notNull().default(0),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('modifiers_group_idx').on(table.groupId, table.sortOrder),
    check('modifiers_price_delta_not_negative', sql`${table.priceDelta} >= 0`),
  ],
);

/** Which modifier groups a product offers, in order (MENU-23). */
export const productModifierGroups = pgTable(
  'product_modifier_groups',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => modifierGroups.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.groupId] }),
    index('product_modifier_groups_group_idx').on(table.groupId),
  ],
);

/**
 * A product at one branch (MENU-30, 32). No row means sold with the shared settings.
 * Sold out while `sold_out_at` is set and `sold_out_until` is null (until reopened by hand) or
 * still ahead (the start of the next business day).
 */
export const branchProducts = pgTable(
  'branch_products',
  {
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    isEnabled: boolean('is_enabled').notNull().default(true),
    soldOutAt: timestamptz('sold_out_at'),
    soldOutUntil: timestamptz('sold_out_until'),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.branchId, table.productId] })],
);

/** A modifier at one branch: sold out without affecting the product (MENU-24). */
export const branchModifiers = pgTable(
  'branch_modifiers',
  {
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id),
    modifierId: uuid('modifier_id')
      .notNull()
      .references(() => modifiers.id),
    soldOutAt: timestamptz('sold_out_at'),
    soldOutUntil: timestamptz('sold_out_until'),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.branchId, table.modifierId] })],
);

/**
 * Branch prices (MENU-31) of exactly one product, variant or modifier. The effective price is
 * the branch price when there is one, otherwise the shared price.
 */
export const branchPrices = pgTable(
  'branch_prices',
  {
    ...standardColumns(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id),
    productId: uuid('product_id').references(() => products.id),
    variantId: uuid('variant_id').references(() => productVariants.id),
    modifierId: uuid('modifier_id').references(() => modifiers.id),
    price: moneyVnd('price').notNull(),
  },
  (table) => [
    check(
      'branch_prices_one_target',
      sql`num_nonnulls(${table.productId}, ${table.variantId}, ${table.modifierId}) = 1`,
    ),
    check('branch_prices_not_negative', sql`${table.price} >= 0`),
    uniqueIndex('branch_prices_product_unique')
      .on(table.branchId, table.productId)
      .where(sql`${table.productId} is not null`),
    uniqueIndex('branch_prices_variant_unique')
      .on(table.branchId, table.variantId)
      .where(sql`${table.variantId} is not null`),
    uniqueIndex('branch_prices_modifier_unique')
      .on(table.branchId, table.modifierId)
      .where(sql`${table.modifierId} is not null`),
  ],
);

/**
 * Preset item notes (POS-03, D-55): "ít cay", "không hành". Shared by every branch, offered as
 * chips in the POS product picker next to the free-text note; a change bumps every branch's menu
 * version so the POS reloads its snapshot.
 */
export const notePresets = pgTable(
  'note_presets',
  {
    ...standardColumns(),
    ...softDelete(),
    name: localizedText('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [index('note_presets_sort_idx').on(table.sortOrder)],
);

/**
 * Menu version of each branch (MENU-40). Every change that a branch's POS would see bumps it;
 * POS reloads the whole menu when the version moves.
 */
export const catalogVersions = pgTable('catalog_versions', {
  branchId: uuid('branch_id')
    .primaryKey()
    .references(() => branches.id),
  version: bigint('version', { mode: 'number' }).notNull().default(0),
  ...timestamps(),
});
