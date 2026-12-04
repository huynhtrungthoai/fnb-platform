import { z } from 'zod';

import { positiveQuantitySchema, recipeTargetTypeSchema } from './kinds.js';

/** Most ingredient lines in one recipe. */
export const MAX_RECIPE_ITEMS = 50;

/** One ingredient of a recipe, in its base unit, with its waste rate (INV-12). */
export const recipeItemSchema = z.object({
  ingredientId: z.uuid(),
  quantity: z.number(),
  /** Extra used beyond `quantity`, in percent. */
  wastePercent: z.number(),
});

/** One ingredient of a recipe. */
export type RecipeItem = z.infer<typeof recipeItemSchema>;

/** A version of a recipe (16: saving makes a new version effective from then on). */
export const recipeVersionSchema = z.object({
  id: z.uuid(),
  targetType: recipeTargetTypeSchema,
  targetId: z.uuid(),
  version: z.number().int(),
  effectiveFrom: z.iso.datetime(),
  createdBy: z.uuid().nullable(),
  note: z.string().nullable(),
  /** Empty: no recipe from this version on (nothing is deducted). */
  items: z.array(recipeItemSchema),
});

/** A version of a recipe. */
export type RecipeVersion = z.infer<typeof recipeVersionSchema>;

/** Body of `PUT /inventory/recipes`: the new version of one product, variant or option. */
export const saveRecipeSchema = z.object({
  targetType: recipeTargetTypeSchema,
  targetId: z.uuid(),
  items: z
    .array(
      z.object({
        ingredientId: z.uuid(),
        quantity: positiveQuantitySchema,
        wastePercent: z
          .number()
          .min(0)
          .max(100)
          .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
            error: 'too_many_decimals',
          })
          .default(0),
      }),
    )
    .max(MAX_RECIPE_ITEMS)
    .refine((items) => new Set(items.map((item) => item.ingredientId)).size === items.length, {
      error: 'duplicate_ingredient',
    }),
  note: z.string().trim().max(300).nullable().default(null),
});

/** Body of `PUT /inventory/recipes`. */
export type SaveRecipe = z.infer<typeof saveRecipeSchema>;
/** Input of `PUT /inventory/recipes` before defaults. */
export type SaveRecipeInput = z.input<typeof saveRecipeSchema>;

/** Query of `GET /inventory/recipes/history`. */
export const recipeHistoryQuerySchema = z.object({
  targetType: recipeTargetTypeSchema,
  targetId: z.uuid(),
});

/** Query of `GET /inventory/recipes/history`. */
export type RecipeHistoryQuery = z.infer<typeof recipeHistoryQuerySchema>;

/**
 * INV-14: whether a product is deducted when sold. `complete`: the product, or each of its
 * variants, has a recipe; `partial`: some variants have none; `missing`: nothing is deducted.
 */
export const recipeStatusSchema = z.enum(['complete', 'partial', 'missing']);

/** Whether a product is deducted when sold. */
export type RecipeStatus = z.infer<typeof recipeStatusSchema>;

/** A product of the recipe list (INV-14). */
export const recipeOverviewItemSchema = z.object({
  productId: z.uuid(),
  status: recipeStatusSchema,
  /** Variants that would sell without any recipe. */
  missingVariantIds: z.array(z.uuid()),
  /** Latest version of the product's own recipe, 0 when it never had one. */
  version: z.number().int(),
  effectiveFrom: z.iso.datetime().nullable(),
});

/** A product of the recipe list. */
export type RecipeOverviewItem = z.infer<typeof recipeOverviewItemSchema>;

/** Current recipes of a product, its variants and the options it offers (INV-10, 11). */
export const productRecipesSchema = z.object({
  productId: z.uuid(),
  product: recipeVersionSchema.nullable(),
  variants: z.array(z.object({ variantId: z.uuid(), recipe: recipeVersionSchema.nullable() })),
  modifiers: z.array(
    z.object({
      modifierId: z.uuid(),
      groupId: z.uuid(),
      recipe: recipeVersionSchema.nullable(),
    }),
  ),
});

/** Current recipes of a product. */
export type ProductRecipes = z.infer<typeof productRecipesSchema>;

/**
 * INV-13: cost of a product at the branch's average cost now, against its price. A line per
 * variant (or one with `variantId: null` for a product without variants).
 */
export const productCostSchema = z.object({
  productId: z.uuid(),
  branchId: z.uuid(),
  lines: z.array(
    z.object({
      variantId: z.uuid().nullable(),
      price: z.number().int(),
      /** Whole VND. */
      cost: z.number().int(),
      hasRecipe: z.boolean(),
      /** cost / price in percent, one decimal; null without a price. */
      costPercent: z.number().nullable(),
      grossMargin: z.number().int(),
    }),
  ),
  modifiers: z.array(
    z.object({
      modifierId: z.uuid(),
      priceDelta: z.number().int(),
      cost: z.number().int(),
      hasRecipe: z.boolean(),
    }),
  ),
  /** Ingredients of these recipes never received at the branch (cost counted as 0). */
  uncostedIngredientIds: z.array(z.uuid()),
});

/** Cost of a product. */
export type ProductCost = z.infer<typeof productCostSchema>;
