import { z } from 'zod';

import { percentSchema } from '../branches.js';
import { localizedTextSchema } from '../localized-text.js';
import { soldOutSchema } from './branch-menu.js';
import { categoryColorSchema } from './categories.js';
import { snapshotNotePresetSchema } from './note-presets.js';
import { priceSchema, productKindSchema } from './products.js';

/** Menu version of a branch (MENU-40): POS reloads the snapshot when it moves. */
export const menuVersionSchema = z.object({
  branchId: z.uuid(),
  version: z.number().int().min(0),
  /** When the version last moved; null before the first change. */
  updatedAt: z.iso.datetime().nullable(),
});

/** Menu version of a branch. */
export type MenuVersion = z.infer<typeof menuVersionSchema>;

/** A category as POS shows it. */
export const snapshotCategorySchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  name: localizedTextSchema,
  imageMediaId: z.uuid().nullable(),
  color: categoryColorSchema.nullable(),
  sortOrder: z.number().int(),
});

/** A variant with the price in force at the branch. */
export const snapshotVariantSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  sku: z.string().nullable(),
  price: priceSchema,
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
});

/** A product as sold at the branch, prices already resolved (branch price, else shared). */
export const snapshotProductSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid(),
  sku: z.string().nullable(),
  name: localizedTextSchema,
  /** Accent-free, lower-case, both languages: POS searches it offline (40 section 4.1). */
  nameSearch: z.string(),
  description: localizedTextSchema.nullable(),
  imageMediaId: z.uuid().nullable(),
  kind: productKindSchema,
  /** Null with variants, or for `open_price`. */
  price: priceSchema.nullable(),
  unit: localizedTextSchema.nullable(),
  /** Null: the branch's rate. */
  taxRatePercent: percentSchema.nullable(),
  sortOrder: z.number().int(),
  variants: z.array(snapshotVariantSchema),
  modifierGroupIds: z.array(z.uuid()),
  /**
   * The mark as stored; POS decides at the moment whether it is still in force (`until`), and
   * treats a product whose required group has every option sold out as sold out too (11).
   */
  soldOut: soldOutSchema.nullable(),
});

/** An option with the price in force at the branch. */
export const snapshotModifierSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  priceDelta: priceSchema,
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
  soldOut: soldOutSchema.nullable(),
});

/** A modifier group offered by at least one product of the snapshot. */
export const snapshotModifierGroupSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  minSelect: z.number().int(),
  maxSelect: z.number().int(),
  maxRepeat: z.number().int(),
  modifiers: z.array(snapshotModifierSchema),
});

/**
 * The whole menu of one branch as POS sells it (MENU-40): visible categories, products that are
 * active and enabled there, branch prices applied. Read in one consistent transaction, so the
 * content always matches `version`.
 */
export const menuSnapshotSchema = z.object({
  branchId: z.uuid(),
  version: z.number().int().min(0),
  generatedAt: z.iso.datetime(),
  categories: z.array(snapshotCategorySchema),
  products: z.array(snapshotProductSchema),
  modifierGroups: z.array(snapshotModifierGroupSchema),
  /** Preset item notes offered as chips in the product picker (D-55); older servers send none. */
  notePresets: z.array(snapshotNotePresetSchema).default([]),
});

/** The whole menu of one branch as POS sells it. */
export type MenuSnapshot = z.infer<typeof menuSnapshotSchema>;
