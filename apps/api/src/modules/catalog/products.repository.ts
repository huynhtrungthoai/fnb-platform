import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, ilike, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';

import { toLimitOffset } from '../../common/http/pagination.js';
import { DB } from '../../db/database.js';
import { escapeLike, matchesNameSearch } from '../../db/search.js';
import {
  branchPrices,
  branchProducts,
  productModifierGroups,
  products,
  productVariants,
} from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { ProductListQuery } from '@fnb/contract';
import type { SQL } from 'drizzle-orm';

/** A product row. */
export type ProductRow = typeof products.$inferSelect;
/** A variant row. */
export type VariantRow = typeof productVariants.$inferSelect;

type ProductValues = Omit<typeof products.$inferInsert, 'id' | 'sortOrder'>;
/** A variant to write; `id` given when it already exists. */
export type VariantValues = Omit<
  typeof productVariants.$inferInsert,
  'productId' | 'id' | 'isDefault'
> & {
  id?: string;
  isDefault: boolean;
};

const isLiveProduct = isNull(products.deletedAt);
const isLiveVariant = isNull(productVariants.deletedAt);

/** Queries on `products`, `product_variants` and the product side of `product_modifier_groups`. */
@Injectable()
export class ProductsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async findById(id: string, executor: Executor = this.db): Promise<ProductRow | undefined> {
    const [row] = await executor
      .select()
      .from(products)
      .where(and(eq(products.id, id), isLiveProduct));
    return row;
  }

  /** Live variants of these products, in display order. */
  variantsOf(productIds: readonly string[], executor: Executor = this.db): Promise<VariantRow[]> {
    if (productIds.length === 0) {
      return Promise.resolve([]);
    }
    return executor
      .select()
      .from(productVariants)
      .where(and(inArray(productVariants.productId, [...productIds]), isLiveVariant))
      .orderBy(asc(productVariants.sortOrder), asc(productVariants.createdAt));
  }

  /** A page of live products, by category then position (MENU-18). */
  async list(
    query: ProductListQuery,
    categoryIds: readonly string[] | null,
    now: Date = new Date(),
  ): Promise<{ rows: ProductRow[]; total: number }> {
    const conditions: SQL[] = [isLiveProduct];
    if (query.branchId && query.availability) {
      // MENU-18 at one branch: no `branch_products` row means enabled and available.
      const isSoldOut = sql`exists (select 1 from ${branchProducts} bp where bp.branch_id = ${query.branchId} and bp.product_id = ${products.id} and bp.sold_out_at is not null and (bp.sold_out_until is null or bp.sold_out_until > ${now}))`;
      const isDisabled = sql`exists (select 1 from ${branchProducts} bp where bp.branch_id = ${query.branchId} and bp.product_id = ${products.id} and bp.is_enabled = false)`;
      conditions.push(
        query.availability === 'sold_out'
          ? isSoldOut
          : query.availability === 'disabled'
            ? isDisabled
            : sql`${products.isActive} and not ${isSoldOut} and not ${isDisabled}`,
      );
    }
    if (categoryIds) {
      if (categoryIds.length === 0) {
        return { rows: [], total: 0 };
      }
      conditions.push(inArray(products.categoryId, [...categoryIds]));
    }
    if (query.status !== 'all') {
      conditions.push(eq(products.isActive, query.status === 'active'));
    }
    if (query.kind) {
      conditions.push(eq(products.kind, query.kind));
    }
    const term = query.search ?? '';
    if (term.length > 0) {
      const search = or(
        matchesNameSearch(products.nameSearch, term),
        ilike(products.sku, `%${escapeLike(term)}%`),
      );
      if (search) {
        conditions.push(search);
      }
    }
    const where = and(...conditions);
    const { limit, offset } = toLimitOffset(query);
    const [rows, totals] = await Promise.all([
      this.db
        .select()
        .from(products)
        .where(where)
        .orderBy(asc(products.categoryId), asc(products.sortOrder), asc(products.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(products).where(where),
    ]);
    return { rows, total: totals[0]?.total ?? 0 };
  }

  /** Branch rows of these products: enabled flag, sold-out mark and branch prices. */
  async atBranch(
    branchId: string,
    productIds: readonly string[],
    variantIds: readonly string[],
  ): Promise<{
    settings: (typeof branchProducts.$inferSelect)[];
    prices: (typeof branchPrices.$inferSelect)[];
  }> {
    if (productIds.length === 0) {
      return { settings: [], prices: [] };
    }
    const [settings, prices] = await Promise.all([
      this.db
        .select()
        .from(branchProducts)
        .where(
          and(
            eq(branchProducts.branchId, branchId),
            inArray(branchProducts.productId, [...productIds]),
          ),
        ),
      this.db
        .select()
        .from(branchPrices)
        .where(
          and(
            eq(branchPrices.branchId, branchId),
            or(
              inArray(branchPrices.productId, [...productIds]),
              variantIds.length > 0 ? inArray(branchPrices.variantId, [...variantIds]) : undefined,
            ),
          ),
        ),
    ]);
    return { settings, prices };
  }

  /** Inserts a product last in its category, with its variants, in one transaction. */
  insert(
    values: ProductValues,
    variants: readonly VariantValues[],
    modifierGroupIds: readonly string[] = [],
  ): Promise<ProductRow> {
    return this.db.transaction(async (tx) => {
      const [last] = await tx
        .select({ max: sql<number | null>`max(${products.sortOrder})` })
        .from(products)
        .where(and(eq(products.categoryId, values.categoryId), isLiveProduct));
      const [row] = await tx
        .insert(products)
        .values({ ...values, sortOrder: (last?.max ?? -1) + 1 })
        .returning();
      if (!row) {
        throw new Error('Product insert returned no row');
      }
      if (variants.length > 0) {
        await tx.insert(productVariants).values(
          variants.map(({ id: _id, ...variant }, index) => ({
            ...variant,
            productId: row.id,
            sortOrder: index,
          })),
        );
      }
      if (modifierGroupIds.length > 0) {
        await tx.insert(productModifierGroups).values(
          modifierGroupIds.map((groupId, index) => ({
            productId: row.id,
            groupId,
            sortOrder: index,
          })),
        );
      }
      return row;
    });
  }

  /**
   * Updates a product and, when `variants` is given, makes its variants exactly that list:
   * listed ids are edited, new entries inserted, unlisted variants soft-deleted.
   */
  async update(
    id: string,
    values: Partial<ProductValues>,
    variants: readonly VariantValues[] | undefined,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (Object.keys(values).length > 0) {
        await tx.update(products).set(values).where(eq(products.id, id));
      } else {
        // Still mark the product as changed when only its variants move.
        await tx.update(products).set({ updatedAt: new Date() }).where(eq(products.id, id));
      }
      if (!variants) {
        return;
      }
      const keptIds = variants.flatMap((variant) => (variant.id ? [variant.id] : []));
      const dropped = and(
        eq(productVariants.productId, id),
        isLiveVariant,
        keptIds.length > 0 ? notInArray(productVariants.id, keptIds) : undefined,
      );
      // Soft-delete first: a kept variant may take over the default flag of a dropped one.
      await tx
        .update(productVariants)
        .set({ deletedAt: new Date(), isDefault: false })
        .where(dropped);
      // Clear defaults so the partial unique index never sees two at once mid-update.
      await tx
        .update(productVariants)
        .set({ isDefault: false })
        .where(and(eq(productVariants.productId, id), isLiveVariant));
      for (const [index, { id: variantId, ...variant }] of variants.entries()) {
        if (variantId) {
          await tx
            .update(productVariants)
            .set({ ...variant, sortOrder: index })
            .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, id)));
        } else {
          await tx.insert(productVariants).values({ ...variant, productId: id, sortOrder: index });
        }
      }
    });
  }

  /** Soft-deletes a product with its variants. Past orders keep their snapshot. */
  async softDelete(id: string): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx.update(products).set({ deletedAt: now }).where(eq(products.id, id));
      await tx
        .update(productVariants)
        .set({ deletedAt: now, isDefault: false })
        .where(and(eq(productVariants.productId, id), isLiveVariant));
    });
  }

  /** Modifier groups offered by each product, in order (MENU-23). */
  async modifierGroupIdsByProduct(productIds: readonly string[]): Promise<Map<string, string[]>> {
    const byProduct = new Map<string, string[]>();
    if (productIds.length === 0) {
      return byProduct;
    }
    const rows = await this.db
      .select({
        productId: productModifierGroups.productId,
        groupId: productModifierGroups.groupId,
      })
      .from(productModifierGroups)
      .where(inArray(productModifierGroups.productId, [...productIds]))
      .orderBy(asc(productModifierGroups.sortOrder));
    for (const row of rows) {
      byProduct.set(row.productId, [...(byProduct.get(row.productId) ?? []), row.groupId]);
    }
    return byProduct;
  }

  /** Makes the product offer exactly these groups, in this order. */
  async setModifierGroups(productId: string, groupIds: readonly string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(productModifierGroups).where(eq(productModifierGroups.productId, productId));
      if (groupIds.length > 0) {
        await tx
          .insert(productModifierGroups)
          .values(groupIds.map((groupId, index) => ({ productId, groupId, sortOrder: index })));
      }
      await tx.update(products).set({ updatedAt: new Date() }).where(eq(products.id, productId));
    });
  }
}
