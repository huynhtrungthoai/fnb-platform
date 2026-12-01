import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';

/**
 * Colours a category may take on POS (TD1): keys of brand colour tokens, never colour values.
 * The apps map each key to a token of `@fnb/design-tokens`.
 */
export const CATEGORY_COLORS = ['red', 'orange', 'amber', 'blue', 'green', 'brown'] as const;

/** Schema of a category colour key. */
export const categoryColorSchema = z.enum(CATEGORY_COLORS);

/** A category colour key. */
export type CategoryColor = z.infer<typeof categoryColorSchema>;

/** A menu category (MENU-01 → 03), as returned by the API. */
export const categorySchema = z.object({
  id: z.uuid(),
  /** Parent of a sub-category; only one level (MENU-03). */
  parentId: z.uuid().nullable(),
  name: localizedTextSchema,
  imageMediaId: z.uuid().nullable(),
  color: categoryColorSchema.nullable(),
  /** Position among its siblings, from 0. */
  sortOrder: z.number().int(),
  showOnPos: z.boolean(),
  /** Shown on the customer channels (web, app, Zalo). */
  showOnline: z.boolean(),
  /** Products filed directly under it, not counting deleted ones. */
  productCount: z.number().int(),
  updatedAt: z.iso.datetime(),
});

/** A menu category. */
export type Category = z.infer<typeof categorySchema>;

/** Body of `POST /categories`. New categories go last among their siblings. */
export const createCategorySchema = z.object({
  name: localizedTextSchema,
  parentId: z.uuid().nullable().default(null),
  imageMediaId: z.uuid().nullable().default(null),
  color: categoryColorSchema.nullable().default(null),
  showOnPos: z.boolean().default(true),
  showOnline: z.boolean().default(true),
});

/** Body of `POST /categories`, as parsed. */
export type CreateCategory = z.infer<typeof createCategorySchema>;

/** Body of `POST /categories`, as a client sends it (defaults may be left out). */
export type CreateCategoryInput = z.input<typeof createCategorySchema>;

/** Body of `PATCH /categories/:id`; fields left out stay as they are. */
export const updateCategorySchema = z
  .object({
    name: localizedTextSchema,
    parentId: z.uuid().nullable(),
    imageMediaId: z.uuid().nullable(),
    color: categoryColorSchema.nullable(),
    showOnPos: z.boolean(),
    showOnline: z.boolean(),
  })
  .partial();

/** Body of `PATCH /categories/:id`. */
export type UpdateCategory = z.infer<typeof updateCategorySchema>;

/**
 * Body of `PUT /categories/order` (MENU-02): the new order of every category under one parent
 * (`null`: the top level). The list must hold exactly those categories.
 */
export const reorderCategoriesSchema = z.object({
  parentId: z.uuid().nullable(),
  categoryIds: z.array(z.uuid()).min(1).max(500),
});

/** Body of `PUT /categories/order`. */
export type ReorderCategories = z.infer<typeof reorderCategoriesSchema>;
