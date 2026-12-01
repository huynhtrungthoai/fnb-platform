import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import { modifierGroups, modifiers, productModifierGroups, products } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { LocalizedText } from '@fnb/contract';

/** A modifier group row. */
export type ModifierGroupRow = typeof modifierGroups.$inferSelect;
/** A modifier row. */
export type ModifierRow = typeof modifiers.$inferSelect;

type GroupValues = Pick<
  typeof modifierGroups.$inferInsert,
  'name' | 'minSelect' | 'maxSelect' | 'maxRepeat' | 'createdBy'
>;
/** An option to write; `id` given when it already exists. */
export interface ModifierValues {
  id?: string;
  name: LocalizedText;
  priceDelta: number;
  isDefault: boolean;
}

const isLiveGroup = isNull(modifierGroups.deletedAt);
const isLiveModifier = isNull(modifiers.deletedAt);

/** Queries on `modifier_groups`, `modifiers` and the group side of `product_modifier_groups`. */
@Injectable()
export class ModifierGroupsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every live group, by name. */
  list(): Promise<ModifierGroupRow[]> {
    return this.db
      .select()
      .from(modifierGroups)
      .where(isLiveGroup)
      .orderBy(sql`${modifierGroups.name} ->> 'vi'`, asc(modifierGroups.createdAt));
  }

  async findById(id: string, executor: Executor = this.db): Promise<ModifierGroupRow | undefined> {
    const [row] = await executor
      .select()
      .from(modifierGroups)
      .where(and(eq(modifierGroups.id, id), isLiveGroup));
    return row;
  }

  /** Ids among `ids` that are live groups. */
  async existingIds(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const rows = await this.db
      .select({ id: modifierGroups.id })
      .from(modifierGroups)
      .where(and(inArray(modifierGroups.id, [...ids]), isLiveGroup));
    return new Set(rows.map((row) => row.id));
  }

  /** Live options of these groups, in display order. */
  modifiersOf(groupIds: readonly string[]): Promise<ModifierRow[]> {
    if (groupIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.db
      .select()
      .from(modifiers)
      .where(and(inArray(modifiers.groupId, [...groupIds]), isLiveModifier))
      .orderBy(asc(modifiers.sortOrder), asc(modifiers.createdAt));
  }

  /** Live products offering each of these groups (MENU-25). */
  async usedBy(
    groupIds: readonly string[],
  ): Promise<{ groupId: string; productId: string; name: LocalizedText }[]> {
    if (groupIds.length === 0) {
      return [];
    }
    return this.db
      .select({
        groupId: productModifierGroups.groupId,
        productId: products.id,
        name: products.name,
      })
      .from(productModifierGroups)
      .innerJoin(products, eq(products.id, productModifierGroups.productId))
      .where(and(inArray(productModifierGroups.groupId, [...groupIds]), isNull(products.deletedAt)))
      .orderBy(sql`${products.name} ->> 'vi'`);
  }

  insert(values: GroupValues, options: readonly ModifierValues[]): Promise<ModifierGroupRow> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(modifierGroups).values(values).returning();
      if (!row) {
        throw new Error('Modifier group insert returned no row');
      }
      await tx.insert(modifiers).values(
        options.map(({ id: _id, ...option }, index) => ({
          ...option,
          groupId: row.id,
          sortOrder: index,
        })),
      );
      return row;
    });
  }

  /**
   * Updates a group and, when `options` is given, makes its options exactly that list: listed
   * ids are edited, new entries inserted, unlisted options soft-deleted.
   */
  async update(
    id: string,
    values: Partial<GroupValues>,
    options: readonly ModifierValues[] | undefined,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(modifierGroups)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(modifierGroups.id, id));
      if (!options) {
        return;
      }
      const keptIds = options.flatMap((option) => (option.id ? [option.id] : []));
      await tx
        .update(modifiers)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(modifiers.groupId, id),
            isLiveModifier,
            keptIds.length > 0 ? notInArray(modifiers.id, keptIds) : undefined,
          ),
        );
      for (const [index, { id: optionId, ...option }] of options.entries()) {
        if (optionId) {
          await tx
            .update(modifiers)
            .set({ ...option, sortOrder: index })
            .where(and(eq(modifiers.id, optionId), eq(modifiers.groupId, id)));
        } else {
          await tx.insert(modifiers).values({ ...option, groupId: id, sortOrder: index });
        }
      }
    });
  }

  async softDelete(id: string): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx.update(modifierGroups).set({ deletedAt: now }).where(eq(modifierGroups.id, id));
      await tx
        .update(modifiers)
        .set({ deletedAt: now })
        .where(and(eq(modifiers.groupId, id), isLiveModifier));
    });
  }
}
