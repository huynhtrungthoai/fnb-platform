import { localize } from '@fnb/i18n';

import type {
  Locale,
  ModifierGroup,
  Product,
  ProductRecipes,
  RecipeTargetType,
  RecipeVersion,
} from '@fnb/contract';

/** Something a recipe belongs to (INV-10, 11): the product, one variant or one option. */
export interface RecipeTarget {
  /** `<type>:<id>`, the value of the target picker. */
  key: string;
  type: RecipeTargetType;
  id: string;
  label: string;
  /** Current version, null when it never had a recipe. */
  recipe: RecipeVersion | null;
  /** Group of an option, for the options table. */
  groupName?: string;
  priceDelta?: number;
}

/** Every recipe target of a product: itself, its variants, then the options it offers. */
export function recipeTargets(
  product: Product,
  recipes: ProductRecipes | undefined,
  groups: readonly ModifierGroup[],
  locale: Locale,
  labels: { product: string; variant: (name: string) => string },
): RecipeTarget[] {
  const variantRecipe = new Map(
    (recipes?.variants ?? []).map((entry) => [entry.variantId, entry.recipe]),
  );
  const modifierRecipe = new Map(
    (recipes?.modifiers ?? []).map((entry) => [entry.modifierId, entry.recipe]),
  );
  const targets: RecipeTarget[] = [
    {
      key: `product:${product.id}`,
      type: 'product',
      id: product.id,
      label: labels.product,
      recipe: recipes?.product ?? null,
    },
    ...product.variants.map((variant) => ({
      key: `variant:${variant.id}`,
      type: 'variant' as const,
      id: variant.id,
      label: labels.variant(localize(variant.name, locale)),
      recipe: variantRecipe.get(variant.id) ?? null,
    })),
  ];
  for (const groupId of product.modifierGroupIds) {
    const group = groups.find((candidate) => candidate.id === groupId);
    for (const modifier of group?.modifiers ?? []) {
      targets.push({
        key: `modifier:${modifier.id}`,
        type: 'modifier',
        id: modifier.id,
        label: localize(modifier.name, locale),
        recipe: modifierRecipe.get(modifier.id) ?? null,
        groupName: localize(group?.name, locale),
        priceDelta: modifier.priceDelta,
      });
    }
  }
  return targets;
}

/** One line being edited: an ingredient, its quantity in the base unit and its waste rate. */
export interface DraftLine {
  key: string;
  ingredientId: string;
  quantity: number | null;
  wastePercent: number | null;
}

/** Lines of a saved version, ready to edit. */
export function draftOf(recipe: RecipeVersion | null): DraftLine[] {
  return (recipe?.items ?? []).map((item, index) => ({
    key: `${item.ingredientId}-${String(index)}`,
    ingredientId: item.ingredientId,
    quantity: item.quantity,
    wastePercent: item.wastePercent,
  }));
}

/** True when the draft says the same as the saved version (saving would make no new version). */
export function isSameAsSaved(draft: readonly DraftLine[], recipe: RecipeVersion | null): boolean {
  const saved = recipe?.items ?? [];
  return (
    draft.length === saved.length &&
    draft.every((line, index) => {
      const item = saved[index];
      return (
        item?.ingredientId === line.ingredientId &&
        item.quantity === line.quantity &&
        item.wastePercent === (line.wastePercent ?? 0)
      );
    })
  );
}

/**
 * Estimated cost of a line at an average cost (INV-12, 13): quantity × (1 + waste) × cost,
 * whole VND. For display while editing; the saved cost comes from the API.
 */
export function lineCost(line: DraftLine, avgCost: number | null): number | null {
  if (avgCost === null || line.quantity === null) {
    return null;
  }
  const used = Math.round(line.quantity * (1 + (line.wastePercent ?? 0) / 100) * 1000) / 1000;
  return Math.round(used * avgCost);
}
