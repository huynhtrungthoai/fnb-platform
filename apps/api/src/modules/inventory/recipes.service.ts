import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, lte, max } from 'drizzle-orm';

import { roundQuantity } from '@fnb/contract';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { isUniqueViolation } from '../../db/errors.js';
import { AuditService } from '../audit/audit.service.js';
import { modifiers, productModifierGroups, products, productVariants } from '../catalog/schema.js';
import { IngredientsService } from './ingredients.service.js';
import { recipeItems, recipes, stockLevels } from './schema.js';
import { WarehousesService } from './warehouses.service.js';

import type { Database, Executor } from '../../db/database.js';
import type {
  ProductCost,
  ProductRecipes,
  RecipeHistoryQuery,
  RecipeItem,
  RecipeOverviewItem,
  RecipeTargetType,
  RecipeVersion,
  SaveRecipe,
} from '@fnb/contract';

type RecipeRow = typeof recipes.$inferSelect;

/** Key of a recipe target in maps. */
export const recipeKey = (targetType: RecipeTargetType, targetId: string): string =>
  `${targetType}:${targetId}`;

/** Quantity of an ingredient a recipe line uses per unit sold, waste included (INV-12). */
export function usedPerUnit(item: Pick<RecipeItem, 'quantity' | 'wastePercent'>): number {
  return roundQuantity(item.quantity * (1 + item.wastePercent / 100));
}

/**
 * Recipes of products, variants and options (INV-10 → 14), in versions: saving makes a new version
 * effective from now, so a sale uses the recipe in force when it was made (16). A product's recipe
 * serves its variants without one of their own; an option's recipe is added per option chosen.
 */
@Injectable()
export class RecipesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly ingredients: IngredientsService,
    private readonly warehouses: WarehousesService,
  ) {}

  /** INV-14: products of the menu and whether selling them deducts stock. */
  async overview(): Promise<RecipeOverviewItem[]> {
    const productRows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(isNull(products.deletedAt))
      .orderBy(asc(products.sortOrder), asc(products.createdAt));
    const variantRows = await this.db
      .select({ id: productVariants.id, productId: productVariants.productId })
      .from(productVariants)
      .where(isNull(productVariants.deletedAt));
    const now = new Date();
    const current = await this.effectiveAt(
      [
        ...productRows.map((row) => ({ targetType: 'product' as const, targetId: row.id })),
        ...variantRows.map((row) => ({ targetType: 'variant' as const, targetId: row.id })),
      ],
      now,
    );
    return productRows.map((product) => {
      const own = current.get(recipeKey('product', product.id));
      const hasOwn = (own?.items.length ?? 0) > 0;
      const variants = variantRows.filter((row) => row.productId === product.id);
      const missingVariantIds = hasOwn
        ? []
        : variants
            .filter((row) => (current.get(recipeKey('variant', row.id))?.items.length ?? 0) === 0)
            .map((row) => row.id);
      const status =
        hasOwn || (variants.length > 0 && missingVariantIds.length === 0)
          ? 'complete'
          : variants.length > 0 && missingVariantIds.length < variants.length
            ? 'partial'
            : 'missing';
      return {
        productId: product.id,
        status,
        missingVariantIds,
        version: own?.version ?? 0,
        effectiveFrom: own?.effectiveFrom ?? null,
      };
    });
  }

  /** Current recipes of a product, its variants and the options of its option groups. */
  async ofProduct(productId: string): Promise<ProductRecipes> {
    const { variants, options } = await this.productTargets(productId);
    const current = await this.effectiveAt(
      [
        { targetType: 'product', targetId: productId },
        ...variants.map((id) => ({ targetType: 'variant' as const, targetId: id })),
        ...options.map((row) => ({ targetType: 'modifier' as const, targetId: row.id })),
      ],
      new Date(),
    );
    return {
      productId,
      product: current.get(recipeKey('product', productId)) ?? null,
      variants: variants.map((variantId) => ({
        variantId,
        recipe: current.get(recipeKey('variant', variantId)) ?? null,
      })),
      modifiers: options.map((row) => ({
        modifierId: row.id,
        groupId: row.groupId,
        recipe: current.get(recipeKey('modifier', row.id)) ?? null,
      })),
    };
  }

  /** Every version of one recipe, newest first. */
  async history(query: RecipeHistoryQuery): Promise<RecipeVersion[]> {
    const rows = await this.db
      .select()
      .from(recipes)
      .where(and(eq(recipes.targetType, query.targetType), eq(recipes.targetId, query.targetId)))
      .orderBy(desc(recipes.version));
    return this.toVersions(rows);
  }

  /**
   * Saves a new version effective now (16: a change only applies to orders made after it). The
   * same items as the current version change nothing.
   */
  async save(input: SaveRecipe, userId: string): Promise<RecipeVersion> {
    const productId = await this.targetProduct(input.targetType, input.targetId);
    await this.ingredients.requireMany(input.items.map((item) => item.ingredientId));
    const now = new Date();
    const current = (
      await this.effectiveAt([{ targetType: input.targetType, targetId: input.targetId }], now)
    ).get(recipeKey(input.targetType, input.targetId));
    if (current && sameItems(current.items, input.items)) {
      return current;
    }
    if (!current && input.items.length === 0) {
      throw new AppError('VALIDATION_FAILED', 'Nothing to save', {
        issues: [{ path: 'items', rule: 'too_small' }],
      });
    }
    let id: string;
    try {
      id = await this.db.transaction(async (tx) => {
        const [last] = await tx
          .select({ version: max(recipes.version) })
          .from(recipes)
          .where(
            and(eq(recipes.targetType, input.targetType), eq(recipes.targetId, input.targetId)),
          );
        const [row] = await tx
          .insert(recipes)
          .values({
            targetType: input.targetType,
            targetId: input.targetId,
            productId,
            version: (last?.version ?? 0) + 1,
            effectiveFrom: now,
            note: input.note,
            createdBy: userId,
          })
          .returning({ id: recipes.id });
        const recipeId = row?.id ?? '';
        if (input.items.length > 0) {
          await tx.insert(recipeItems).values(
            input.items.map((item, index) => ({
              recipeId,
              ingredientId: item.ingredientId,
              quantity: item.quantity,
              wastePercent: item.wastePercent,
              sortOrder: index,
            })),
          );
        }
        return recipeId;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('CONFLICT', 'The recipe was saved by someone else at once', {
          cause: error,
        });
      }
      throw error;
    }
    const [saved] = await this.toVersions(
      await this.db.select().from(recipes).where(eq(recipes.id, id)),
    );
    if (!saved) {
      throw notFound('recipe', id);
    }
    this.audit.describe({
      entityType: 'recipe',
      entityId: input.targetId,
      before: current ? { version: current.version, items: current.items } : null,
      after: { version: saved.version, items: saved.items, targetType: input.targetType },
    });
    return saved;
  }

  /**
   * Recipes in force at an instant, by target (latest version with `effective_from` at or before
   * it). Targets without any are missing from the map.
   */
  async effectiveAt(
    targets: readonly { targetType: RecipeTargetType; targetId: string }[],
    at: Date,
    executor: Executor = this.db,
  ): Promise<Map<string, RecipeVersion>> {
    const ids = [...new Set(targets.map((target) => target.targetId))];
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await executor
      .selectDistinctOn([recipes.targetType, recipes.targetId])
      .from(recipes)
      .where(and(inArray(recipes.targetId, ids), lte(recipes.effectiveFrom, at)))
      .orderBy(
        recipes.targetType,
        recipes.targetId,
        desc(recipes.effectiveFrom),
        desc(recipes.version),
      );
    const wanted = new Set(targets.map((target) => recipeKey(target.targetType, target.targetId)));
    const versions = await this.toVersions(
      rows.filter((row) => wanted.has(recipeKey(row.targetType, row.targetId))),
      executor,
    );
    return new Map(
      versions.map((version) => [recipeKey(version.targetType, version.targetId), version]),
    );
  }

  /** INV-13: cost of a product's sellable lines and options at the branch's average cost now. */
  async cost(productId: string, branchId: string): Promise<ProductCost> {
    const [product] = await this.db
      .select({ id: products.id, price: products.price })
      .from(products)
      .where(and(eq(products.id, productId), isNull(products.deletedAt)));
    if (!product) {
      throw notFound('product', productId);
    }
    const variants = await this.db
      .select({ id: productVariants.id, price: productVariants.price })
      .from(productVariants)
      .where(and(eq(productVariants.productId, productId), isNull(productVariants.deletedAt)))
      .orderBy(asc(productVariants.sortOrder));
    const recipesNow = await this.ofProduct(productId);
    const optionIds = recipesNow.modifiers.map((row) => row.modifierId);
    const optionRows =
      optionIds.length > 0
        ? await this.db
            .select({ id: modifiers.id, priceDelta: modifiers.priceDelta })
            .from(modifiers)
            .where(inArray(modifiers.id, optionIds))
        : [];
    const warehouse = await this.warehouses.defaultFor(branchId);
    const levels = new Map(
      (
        await this.db.select().from(stockLevels).where(eq(stockLevels.warehouseId, warehouse.id))
      ).map((row) => [row.ingredientId, row]),
    );
    const uncosted = new Set<string>();
    const costOf = (recipe: RecipeVersion | null): number => {
      let total = 0;
      for (const item of recipe?.items ?? []) {
        const level = levels.get(item.ingredientId);
        if (!level || level.avgCost === 0) {
          uncosted.add(item.ingredientId);
        }
        total += usedPerUnit(item) * (level?.avgCost ?? 0);
      }
      return Math.round(total);
    };
    const line = (variantId: string | null, price: number, recipe: RecipeVersion | null) => {
      const cost = costOf(recipe);
      return {
        variantId,
        price,
        cost,
        hasRecipe: (recipe?.items.length ?? 0) > 0,
        costPercent: price > 0 ? Math.round((cost / price) * 1000) / 10 : null,
        grossMargin: price - cost,
      };
    };
    const lines =
      variants.length > 0
        ? variants.map((variant) => {
            const own = recipesNow.variants.find((row) => row.variantId === variant.id)?.recipe;
            const recipe = own && own.items.length > 0 ? own : recipesNow.product;
            return line(variant.id, variant.price, recipe ?? null);
          })
        : [line(null, product.price ?? 0, recipesNow.product)];
    return {
      productId,
      branchId,
      lines,
      modifiers: recipesNow.modifiers.map((row) => ({
        modifierId: row.modifierId,
        priceDelta: optionRows.find((option) => option.id === row.modifierId)?.priceDelta ?? 0,
        cost: costOf(row.recipe),
        hasRecipe: (row.recipe?.items.length ?? 0) > 0,
      })),
      uncostedIngredientIds: [...uncosted],
    };
  }

  /** Variants and options of a live product (`404` otherwise). */
  private async productTargets(productId: string) {
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, productId), isNull(products.deletedAt)));
    if (!product) {
      throw notFound('product', productId);
    }
    const variants = await this.db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(and(eq(productVariants.productId, productId), isNull(productVariants.deletedAt)))
      .orderBy(asc(productVariants.sortOrder));
    const options = await this.db
      .select({ id: modifiers.id, groupId: modifiers.groupId })
      .from(productModifierGroups)
      .innerJoin(modifiers, eq(modifiers.groupId, productModifierGroups.groupId))
      .where(and(eq(productModifierGroups.productId, productId), isNull(modifiers.deletedAt)))
      .orderBy(asc(productModifierGroups.sortOrder), asc(modifiers.sortOrder));
    return { variants: variants.map((row) => row.id), options };
  }

  /** Product a product or variant recipe belongs to; null for an option. `400` when unknown. */
  private async targetProduct(type: RecipeTargetType, id: string): Promise<string | null> {
    const invalid = () =>
      new AppError('RECIPE_TARGET_INVALID', `No live ${type} ${id}`, {
        params: { targetType: type, targetId: id },
      });
    switch (type) {
      case 'product': {
        const [row] = await this.db
          .select({ id: products.id })
          .from(products)
          .where(and(eq(products.id, id), isNull(products.deletedAt)));
        if (!row) {
          throw invalid();
        }
        return row.id;
      }
      case 'variant': {
        const [row] = await this.db
          .select({ productId: productVariants.productId })
          .from(productVariants)
          .where(and(eq(productVariants.id, id), isNull(productVariants.deletedAt)));
        if (!row) {
          throw invalid();
        }
        return row.productId;
      }
      case 'modifier': {
        const [row] = await this.db
          .select({ id: modifiers.id })
          .from(modifiers)
          .where(and(eq(modifiers.id, id), isNull(modifiers.deletedAt)));
        if (!row) {
          throw invalid();
        }
        return null;
      }
    }
  }

  private async toVersions(
    rows: readonly RecipeRow[],
    executor: Executor = this.db,
  ): Promise<RecipeVersion[]> {
    const ids = rows.map((row) => row.id);
    const items =
      ids.length > 0
        ? await executor
            .select()
            .from(recipeItems)
            .where(inArray(recipeItems.recipeId, ids))
            .orderBy(asc(recipeItems.sortOrder))
        : [];
    return rows.map((row) => ({
      id: row.id,
      targetType: row.targetType,
      targetId: row.targetId,
      version: row.version,
      effectiveFrom: row.effectiveFrom.toISOString(),
      createdBy: row.createdBy,
      note: row.note,
      items: items
        .filter((item) => item.recipeId === row.id)
        .map((item) => ({
          ingredientId: item.ingredientId,
          quantity: item.quantity,
          wastePercent: item.wastePercent,
        })),
    }));
  }
}

/** True when two item lists are the same, in the same order. */
function sameItems(a: readonly RecipeItem[], b: readonly RecipeItem[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (item, index) =>
        item.ingredientId === b[index]?.ingredientId &&
        item.quantity === b[index]?.quantity &&
        item.wastePercent === b[index]?.wastePercent,
    )
  );
}
