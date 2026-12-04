import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, inArray, isNull, or, sql } from 'drizzle-orm';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { isUniqueViolation } from '../../db/errors.js';
import { escapeLike } from '../../db/search.js';
import { AuditService } from '../audit/audit.service.js';
import { ingredientGroups, ingredients, ingredientUnits, supplierIngredients } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type {
  CreateIngredient,
  CreateIngredientGroup,
  Ingredient,
  IngredientGroup,
  IngredientListQuery,
  IngredientUnitInput,
  UpdateIngredient,
  UpdateIngredientGroup,
} from '@fnb/contract';

/** An ingredient row. */
export type IngredientRow = typeof ingredients.$inferSelect;
/** A purchase unit row. */
export type IngredientUnitRow = typeof ingredientUnits.$inferSelect;

/**
 * Ingredients, their groups and purchase units (INV-01, 02). Shared by every branch and edited
 * with `inventory.manage_items` (business level); read with `inventory.view` at any branch.
 */
@Injectable()
export class IngredientsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async listGroups(): Promise<IngredientGroup[]> {
    const rows = await this.db
      .select({
        id: ingredientGroups.id,
        name: ingredientGroups.name,
        sortOrder: ingredientGroups.sortOrder,
        ingredientCount: count(ingredients.id),
      })
      .from(ingredientGroups)
      .leftJoin(
        ingredients,
        and(eq(ingredients.groupId, ingredientGroups.id), eq(ingredients.isActive, true)),
      )
      .where(isNull(ingredientGroups.deletedAt))
      .groupBy(ingredientGroups.id)
      .orderBy(asc(ingredientGroups.sortOrder), asc(ingredientGroups.createdAt));
    return rows;
  }

  async createGroup(input: CreateIngredientGroup, userId: string): Promise<IngredientGroup> {
    const [row] = await this.db
      .insert(ingredientGroups)
      .values({ name: input.name, sortOrder: input.sortOrder, createdBy: userId })
      .returning();
    if (!row) {
      throw new Error('ingredient group was not written');
    }
    this.audit.describe({ entityType: 'ingredient_group', entityId: row.id, after: input });
    return { id: row.id, name: row.name, sortOrder: row.sortOrder, ingredientCount: 0 };
  }

  async updateGroup(id: string, input: UpdateIngredientGroup): Promise<IngredientGroup> {
    const before = await this.findGroup(id);
    await this.db
      .update(ingredientGroups)
      .set({
        ...(input.name ? { name: input.name } : {}),
        ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
      })
      .where(eq(ingredientGroups.id, id));
    this.audit.describe({
      entityType: 'ingredient_group',
      entityId: id,
      before: { name: before.name, sortOrder: before.sortOrder },
      after: input,
    });
    const group = (await this.listGroups()).find((row) => row.id === id);
    if (!group) {
      throw notFound('ingredient_group', id);
    }
    return group;
  }

  /** Removes an empty group (`409 INGREDIENT_GROUP_IN_USE` while ingredients name it). */
  async removeGroup(id: string): Promise<void> {
    const group = await this.findGroup(id);
    const [used] = await this.db
      .select({ total: count() })
      .from(ingredients)
      .where(eq(ingredients.groupId, id));
    if ((used?.total ?? 0) > 0) {
      throw new AppError('INGREDIENT_GROUP_IN_USE', `Group ${id} still has ingredients`, {
        params: { count: used?.total ?? 0 },
      });
    }
    await this.db
      .update(ingredientGroups)
      .set({ deletedAt: new Date() })
      .where(eq(ingredientGroups.id, id));
    this.audit.describe({ entityType: 'ingredient_group', entityId: id, before: group });
  }

  async list(query: IngredientListQuery): Promise<Ingredient[]> {
    const conditions = [
      query.includeInactive ? undefined : eq(ingredients.isActive, true),
      query.groupId ? eq(ingredients.groupId, query.groupId) : undefined,
      query.search
        ? or(
            sql`fnb_search_text(${ingredients.name}) like '%' || fnb_search_text(jsonb_build_object('vi', ${escapeLike(query.search)}::text)) || '%'`,
            sql`${ingredients.code} ilike ${`%${escapeLike(query.search)}%`}`,
          )
        : undefined,
    ];
    const rows = await this.db
      .select()
      .from(ingredients)
      .where(and(...conditions))
      .orderBy(asc(ingredients.code));
    return this.toIngredients(rows);
  }

  async get(id: string, executor: Executor = this.db): Promise<Ingredient> {
    const [row] = await executor.select().from(ingredients).where(eq(ingredients.id, id));
    if (!row) {
      throw notFound('ingredient', id);
    }
    const [ingredient] = await this.toIngredients([row], executor);
    if (!ingredient) {
      throw notFound('ingredient', id);
    }
    return ingredient;
  }

  async create(input: CreateIngredient, userId: string): Promise<Ingredient> {
    const id = await this.db.transaction(async (tx) => {
      if (input.groupId) {
        await this.findGroup(input.groupId, tx);
      }
      const [row] = await this.writeIngredient(() =>
        tx
          .insert(ingredients)
          .values({
            code: input.code,
            name: input.name,
            groupId: input.groupId,
            baseUnit: input.baseUnit,
            minStock: input.minStock,
            note: input.note,
            createdBy: userId,
          })
          .returning({ id: ingredients.id }),
      );
      const ingredientId = row?.id ?? '';
      await this.replaceUnits(tx, ingredientId, input.units);
      return ingredientId;
    });
    const ingredient = await this.get(id);
    this.audit.describe({ entityType: 'ingredient', entityId: id, after: ingredient });
    return ingredient;
  }

  async update(id: string, input: UpdateIngredient): Promise<Ingredient> {
    const before = await this.get(id);
    await this.db.transaction(async (tx) => {
      if (input.groupId) {
        await this.findGroup(input.groupId, tx);
      }
      await this.writeIngredient(() =>
        tx
          .update(ingredients)
          .set({
            ...(input.code === undefined ? {} : { code: input.code }),
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.groupId === undefined ? {} : { groupId: input.groupId }),
            ...(input.baseUnit === undefined ? {} : { baseUnit: input.baseUnit }),
            ...(input.minStock === undefined ? {} : { minStock: input.minStock }),
            ...(input.note === undefined ? {} : { note: input.note }),
            ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
            updatedAt: new Date(),
          })
          .where(eq(ingredients.id, id))
          .returning({ id: ingredients.id }),
      );
      if (input.units) {
        await this.replaceUnits(tx, id, input.units);
      }
    });
    const after = await this.get(id);
    this.audit.describe({ entityType: 'ingredient', entityId: id, before, after });
    return after;
  }

  /**
   * Active ingredients by id, for documents and recipes: unknown ids are `404`, stopped ones
   * `409 INGREDIENT_INACTIVE` unless `allowInactive`.
   */
  async requireMany(
    ids: readonly string[],
    executor: Executor = this.db,
    options: { allowInactive?: boolean } = {},
  ): Promise<Map<string, IngredientRow>> {
    const unique = [...new Set(ids)];
    const rows =
      unique.length > 0
        ? await executor.select().from(ingredients).where(inArray(ingredients.id, unique))
        : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const id of unique) {
      const row = byId.get(id);
      if (!row) {
        throw notFound('ingredient', id);
      }
      if (!row.isActive && !options.allowInactive) {
        throw new AppError('INGREDIENT_INACTIVE', `Ingredient ${id} is stopped`, {
          params: { ingredientId: id },
        });
      }
    }
    return byId;
  }

  /** Live purchase units of some ingredients. */
  async unitsOf(
    ingredientIds: readonly string[],
    executor: Executor = this.db,
  ): Promise<IngredientUnitRow[]> {
    if (ingredientIds.length === 0) {
      return [];
    }
    return executor
      .select()
      .from(ingredientUnits)
      .where(
        and(
          inArray(ingredientUnits.ingredientId, [...ingredientIds]),
          isNull(ingredientUnits.deletedAt),
        ),
      )
      .orderBy(asc(ingredientUnits.sortOrder));
  }

  private async findGroup(id: string, executor: Executor = this.db) {
    const [row] = await executor
      .select()
      .from(ingredientGroups)
      .where(and(eq(ingredientGroups.id, id), isNull(ingredientGroups.deletedAt)));
    if (!row) {
      throw notFound('ingredient_group', id);
    }
    return row;
  }

  /** Runs an insert or update of an ingredient, turning a duplicate code into its error. */
  private async writeIngredient<T>(write: () => Promise<T[]>): Promise<T[]> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('INGREDIENT_CODE_TAKEN', 'Ingredient code already used', {
          cause: error,
        });
      }
      throw error;
    }
  }

  /** Makes the live units of an ingredient match the list; units left out are soft-deleted. */
  private async replaceUnits(
    tx: Executor,
    ingredientId: string,
    units: readonly IngredientUnitInput[],
  ): Promise<void> {
    const existing = await this.unitsOf([ingredientId], tx);
    const kept = new Set(units.flatMap((unit) => (unit.id ? [unit.id] : [])));
    for (const row of existing) {
      if (!kept.has(row.id)) {
        await tx
          .update(ingredientUnits)
          .set({ deletedAt: new Date() })
          .where(eq(ingredientUnits.id, row.id));
      }
    }
    for (const [index, unit] of units.entries()) {
      const current = unit.id ? existing.find((row) => row.id === unit.id) : undefined;
      if (unit.id && !current) {
        throw notFound('ingredient_unit', unit.id);
      }
      if (current) {
        await tx
          .update(ingredientUnits)
          .set({ name: unit.name, factor: unit.factor, sortOrder: index })
          .where(eq(ingredientUnits.id, current.id));
      } else {
        await tx
          .insert(ingredientUnits)
          .values({ ingredientId, name: unit.name, factor: unit.factor, sortOrder: index });
      }
    }
  }

  private async toIngredients(
    rows: readonly IngredientRow[],
    executor: Executor = this.db,
  ): Promise<Ingredient[]> {
    const ids = rows.map((row) => row.id);
    const units = await this.unitsOf(ids, executor);
    const supplierLinks =
      ids.length > 0
        ? await executor
            .select()
            .from(supplierIngredients)
            .where(inArray(supplierIngredients.ingredientId, ids))
        : [];
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      groupId: row.groupId,
      baseUnit: row.baseUnit,
      minStock: row.minStock,
      note: row.note,
      isActive: row.isActive,
      units: units
        .filter((unit) => unit.ingredientId === row.id)
        .map((unit) => ({
          id: unit.id,
          name: unit.name,
          factor: unit.factor,
          sortOrder: unit.sortOrder,
        })),
      supplierIds: supplierLinks
        .filter((link) => link.ingredientId === row.id)
        .map((link) => link.supplierId),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }
}
