import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import { categories, products } from './schema.js';

import type { Database, Executor } from '../../db/database.js';

/** A category row. */
export type CategoryRow = typeof categories.$inferSelect;

/** A category row with the number of live products filed under it. */
export type CategoryWithCount = CategoryRow & { productCount: number };

const isLive = isNull(categories.deletedAt);

/** Queries on `categories`. Deleted rows are never returned. */
@Injectable()
export class CategoriesRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every live category with its product count: top level first, each by `sort_order`. */
  async list(): Promise<CategoryWithCount[]> {
    const productCount = this.db
      .select({
        categoryId: products.categoryId,
        // Cast in SQL: a count read through a subquery arrives as a string otherwise.
        total: sql<number>`count(*)::int`.as('total'),
      })
      .from(products)
      .where(isNull(products.deletedAt))
      .groupBy(products.categoryId)
      .as('product_count');
    const rows = await this.db
      .select({ category: categories, total: productCount.total })
      .from(categories)
      .leftJoin(productCount, eq(productCount.categoryId, categories.id))
      .where(isLive)
      .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
    return rows.map((row) => ({ ...row.category, productCount: row.total ?? 0 }));
  }

  async findById(id: string, executor: Executor = this.db): Promise<CategoryRow | undefined> {
    const [row] = await executor
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), isLive));
    return row;
  }

  /** Live categories directly under `parentId` (`null`: the top level), in order. */
  children(parentId: string | null, executor: Executor = this.db): Promise<CategoryRow[]> {
    return executor
      .select()
      .from(categories)
      .where(
        and(parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId), isLive),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
  }

  async countLiveProducts(categoryId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(products)
      .where(and(eq(products.categoryId, categoryId), isNull(products.deletedAt)));
    return row?.total ?? 0;
  }

  /** Inserts after the last sibling. */
  insert(values: Omit<typeof categories.$inferInsert, 'sortOrder'>): Promise<CategoryRow> {
    return this.db.transaction(async (tx) => {
      const parentId = values.parentId ?? null;
      const [last] = await tx
        .select({ max: sql<number | null>`max(${categories.sortOrder})` })
        .from(categories)
        .where(
          and(parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId), isLive),
        );
      const [row] = await tx
        .insert(categories)
        .values({ ...values, sortOrder: (last?.max ?? -1) + 1 })
        .returning();
      if (!row) {
        throw new Error('Category insert returned no row');
      }
      return row;
    });
  }

  async update(
    id: string,
    values: Partial<typeof categories.$inferInsert>,
  ): Promise<CategoryRow | undefined> {
    const [row] = await this.db
      .update(categories)
      .set(values)
      .where(and(eq(categories.id, id), isLive))
      .returning();
    return row;
  }

  async softDelete(id: string): Promise<void> {
    await this.db
      .update(categories)
      .set({ deletedAt: new Date() })
      .where(and(eq(categories.id, id), isLive));
  }

  /** Writes `sort_order` = position in `ids`, in one transaction. */
  async reorder(ids: readonly string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.update(categories).set({ sortOrder: index }).where(eq(categories.id, id));
      }
    });
  }
}
