import { skipToken, useMutation, useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';
import { useInvalidateInventory } from './use-ingredients';

import type { RecipeHistoryQuery, SaveRecipeInput } from '@fnb/contract';

/** Recipe status of every product (INV-14). */
export function useRecipeOverview(options: { enabled?: boolean } = {}) {
  const { recipes } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.recipes,
    queryFn: ({ signal }) => recipes.overview(signal),
    enabled: options.enabled ?? true,
  });
}

/** Current recipes of a product, its variants and options; `productId` null waits. */
export function useProductRecipes(productId: string | null) {
  const { recipes } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.productRecipes(productId ?? ''),
    queryFn: productId ? ({ signal }) => recipes.forProduct(productId, signal) : skipToken,
  });
}

/** Versions of one recipe, newest first; `query` null waits. */
export function useRecipeHistory(query: RecipeHistoryQuery | null) {
  const { recipes } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.recipeHistory(query),
    queryFn: query ? ({ signal }) => recipes.history(query, signal) : skipToken,
  });
}

/** Cost and gross margin of a product at the working branch; `productId` null waits. */
export function useProductCost(productId: string | null, options: { enabled?: boolean } = {}) {
  const { recipes } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.productCost(productId ?? ''),
    queryFn:
      productId && (options.enabled ?? true)
        ? ({ signal }) => recipes.cost(productId, signal)
        : skipToken,
  });
}

/** Saves a new version of a recipe. */
export function useSaveRecipe() {
  const { recipes } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: SaveRecipeInput) => recipes.save(input),
    onSuccess: invalidate,
  });
}
