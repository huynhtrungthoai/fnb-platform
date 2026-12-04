import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import { positiveQuantitySchema, quantitySchema } from './kinds.js';

/** Longest ingredient, group or unit name. */
export const INGREDIENT_NAME_MAX = 120;

/** Ingredient codes: upper-case letters, digits and dashes, `NL-001`. */
export const ingredientCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{0,19}$/, { error: 'invalid_code' });

const nameSchema = localizedTextSchema.refine(
  (value) =>
    value.vi.length <= INGREDIENT_NAME_MAX && (value.en?.length ?? 0) <= INGREDIENT_NAME_MAX,
  { error: 'too_long' },
);

/** A group of ingredients (INV-01). */
export const ingredientGroupSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  sortOrder: z.number().int(),
  /** Active ingredients in the group. */
  ingredientCount: z.number().int(),
});

/** A group of ingredients. */
export type IngredientGroup = z.infer<typeof ingredientGroupSchema>;

/** Body of `POST /inventory/ingredient-groups`. */
export const createIngredientGroupSchema = z.object({
  name: nameSchema,
  sortOrder: z.number().int().min(0).default(0),
});

/** Body of `POST /inventory/ingredient-groups`. */
export type CreateIngredientGroup = z.infer<typeof createIngredientGroupSchema>;
/** Input of `POST /inventory/ingredient-groups` before defaults. */
export type CreateIngredientGroupInput = z.input<typeof createIngredientGroupSchema>;

/** Body of `PATCH /inventory/ingredient-groups/:id`. */
export const updateIngredientGroupSchema = createIngredientGroupSchema.partial();

/** Body of `PATCH /inventory/ingredient-groups/:id`. */
export type UpdateIngredientGroup = z.infer<typeof updateIngredientGroupSchema>;

/** A purchase unit of an ingredient (INV-02): `factor` base units make one. */
export const ingredientUnitSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  factor: z.number(),
  sortOrder: z.number().int(),
});

/** A purchase unit of an ingredient. */
export type IngredientUnit = z.infer<typeof ingredientUnitSchema>;

/** A purchase unit as sent: `id` keeps an existing unit, without it a unit is added. */
export const ingredientUnitInputSchema = z.object({
  id: z.uuid().optional(),
  name: nameSchema,
  factor: positiveQuantitySchema,
});

/** A purchase unit as sent. */
export type IngredientUnitInput = z.infer<typeof ingredientUnitInputSchema>;

/** An ingredient (INV-01, 02), shared by every branch. */
export const ingredientSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: localizedTextSchema,
  groupId: z.uuid().nullable(),
  baseUnit: localizedTextSchema,
  /** INV-44, base unit. */
  minStock: z.number(),
  note: z.string().nullable(),
  isActive: z.boolean(),
  units: z.array(ingredientUnitSchema),
  /** Suppliers that usually supply it (INV-03). */
  supplierIds: z.array(z.uuid()),
  updatedAt: z.iso.datetime(),
});

/** An ingredient. */
export type Ingredient = z.infer<typeof ingredientSchema>;

const unitsSchema = z.array(ingredientUnitInputSchema).max(10);

/** Body of `POST /inventory/ingredients`. */
export const createIngredientSchema = z.object({
  code: ingredientCodeSchema,
  name: nameSchema,
  groupId: z.uuid().nullable().default(null),
  baseUnit: nameSchema,
  minStock: quantitySchema.min(0).default(0),
  note: z.string().trim().max(500).nullable().default(null),
  units: unitsSchema.default([]),
});

/** Body of `POST /inventory/ingredients`. */
export type CreateIngredient = z.infer<typeof createIngredientSchema>;
/** Input of `POST /inventory/ingredients` before defaults. */
export type CreateIngredientInput = z.input<typeof createIngredientSchema>;

/**
 * Body of `PATCH /inventory/ingredients/:id`. `units`, when sent, is the full list: units left
 * out are removed (kept for the receipts that name them).
 */
export const updateIngredientSchema = z.object({
  code: ingredientCodeSchema.optional(),
  name: nameSchema.optional(),
  groupId: z.uuid().nullable().optional(),
  baseUnit: nameSchema.optional(),
  minStock: quantitySchema.min(0).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  units: unitsSchema.optional(),
});

/** Body of `PATCH /inventory/ingredients/:id`. */
export type UpdateIngredient = z.infer<typeof updateIngredientSchema>;

/** Query of `GET /inventory/ingredients`. */
export const ingredientListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  groupId: z.uuid().optional(),
  /** Also list stopped ingredients. */
  includeInactive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

/** Query of `GET /inventory/ingredients`. */
export type IngredientListQuery = z.infer<typeof ingredientListQuerySchema>;
