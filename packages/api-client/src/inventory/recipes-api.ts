import {
  productCostSchema,
  productRecipesSchema,
  recipeOverviewItemSchema,
  recipeVersionSchema,
} from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  ProductCost,
  ProductRecipes,
  RecipeHistoryQuery,
  RecipeOverviewItem,
  RecipeVersion,
  SaveRecipeInput,
} from '@fnb/contract';

/** Recipes of products, variants and options, and product cost (INV-10 → 14). */
export interface RecipesApi {
  /** Whether each product is deducted when sold (INV-14). */
  overview(signal?: AbortSignal): Promise<RecipeOverviewItem[]>;
  /** Current recipes of a product, its variants and the options it offers. */
  forProduct(productId: string, signal?: AbortSignal): Promise<ProductRecipes>;
  /** Every version of one recipe, newest first. */
  history(query: RecipeHistoryQuery, signal?: AbortSignal): Promise<RecipeVersion[]>;
  /** Cost and gross margin at the working branch (INV-13, `inventory.view_cost`). */
  cost(productId: string, signal?: AbortSignal): Promise<ProductCost>;
  /** Saves a new version, effective now; an empty list stops deducting. */
  save(input: SaveRecipeInput): Promise<RecipeVersion>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the recipe calls to an HTTP client. */
export function createRecipesApi(http: HttpClient): RecipesApi {
  const product = (id: string) => `/inventory/recipes/products/${encodeURIComponent(id)}`;
  return {
    overview: (signal) =>
      http.get('/inventory/recipes', recipeOverviewItemSchema.array(), withSignal(signal)),
    forProduct: (productId, signal) =>
      http.get(product(productId), productRecipesSchema, withSignal(signal)),
    history: (query, signal) =>
      http.get('/inventory/recipes/history', recipeVersionSchema.array(), {
        query: { targetType: query.targetType, targetId: query.targetId },
        ...withSignal(signal),
      }),
    cost: (productId, signal) =>
      http.get(`${product(productId)}/cost`, productCostSchema, withSignal(signal)),
    save: (input) => http.put('/inventory/recipes', recipeVersionSchema, { body: input }),
  };
}
