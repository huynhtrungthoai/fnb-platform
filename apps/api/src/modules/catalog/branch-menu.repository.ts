import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import {
  branchModifiers,
  branchPrices,
  branchProducts,
  modifiers,
  products,
  productVariants,
} from './schema.js';

import type { Database, Transaction } from '../../db/database.js';
import type { UpdateBranchMenu } from '@fnb/contract';

/** A `branch_products` row. */
export type BranchProductRow = typeof branchProducts.$inferSelect;
/** A `branch_prices` row. */
export type BranchPriceRow = typeof branchPrices.$inferSelect;
/** A `branch_modifiers` row. */
export type BranchModifierRow = typeof branchModifiers.$inferSelect;

/** Facts about a product that decide whether a branch price makes sense. */
export interface ProductPricingFacts {
  id: string;
  kind: string;
  variantCount: number;
}

/** Queries on the per-branch tables: `branch_products`, `branch_prices`, `branch_modifiers`. */
@Injectable()
export class BranchMenuRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async read(branchId: string): Promise<{
    products: BranchProductRow[];
    prices: BranchPriceRow[];
    modifiers: BranchModifierRow[];
  }> {
    const [productRows, prices, modifierRows] = await Promise.all([
      this.db.select().from(branchProducts).where(eq(branchProducts.branchId, branchId)),
      this.db.select().from(branchPrices).where(eq(branchPrices.branchId, branchId)),
      this.db.select().from(branchModifiers).where(eq(branchModifiers.branchId, branchId)),
    ]);
    return { products: productRows, prices, modifiers: modifierRows };
  }

  /** Live products among `ids`, with what decides whether they take a branch price. */
  async productFacts(ids: readonly string[]): Promise<Map<string, ProductPricingFacts>> {
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ id: products.id, kind: products.kind, variantId: productVariants.id })
      .from(products)
      .leftJoin(
        productVariants,
        and(eq(productVariants.productId, products.id), isNull(productVariants.deletedAt)),
      )
      .where(and(inArray(products.id, [...ids]), isNull(products.deletedAt)));
    const facts = new Map<string, ProductPricingFacts>();
    for (const row of rows) {
      const current = facts.get(row.id) ?? { id: row.id, kind: row.kind, variantCount: 0 };
      facts.set(row.id, {
        ...current,
        variantCount: current.variantCount + (row.variantId ? 1 : 0),
      });
    }
    return facts;
  }

  /** Live variants among `ids`. */
  async existingVariantIds(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const rows = await this.db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(and(inArray(productVariants.id, [...ids]), isNull(productVariants.deletedAt)));
    return new Set(rows.map((row) => row.id));
  }

  /** Live modifier options among `ids`. */
  async existingModifierIds(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const rows = await this.db
      .select({ id: modifiers.id })
      .from(modifiers)
      .where(and(inArray(modifiers.id, [...ids]), isNull(modifiers.deletedAt)));
    return new Set(rows.map((row) => row.id));
  }

  /** Applies prices and enabled flags of one branch in one transaction (MENU-30, 31). */
  async apply(branchId: string, change: UpdateBranchMenu, createdBy: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const item of change.products) {
        if (item.price !== undefined) {
          await setPrice(tx, branchId, { productId: item.productId }, item.price, createdBy);
        }
        if (item.isEnabled !== undefined) {
          await tx
            .insert(branchProducts)
            .values({ branchId, productId: item.productId, isEnabled: item.isEnabled })
            .onConflictDoUpdate({
              target: [branchProducts.branchId, branchProducts.productId],
              set: { isEnabled: item.isEnabled, updatedAt: new Date() },
            });
        }
      }
      for (const item of change.variants) {
        await setPrice(tx, branchId, { variantId: item.variantId }, item.price, createdBy);
      }
      for (const item of change.modifiers) {
        await setPrice(tx, branchId, { modifierId: item.modifierId }, item.price, createdBy);
      }
    });
  }

  /**
   * MENU-33: makes the target's branch prices and/or selling switches those of the source, in
   * one transaction. Sold-out marks of the target stay as they are.
   */
  async copy(
    sourceBranchId: string,
    targetBranchId: string,
    parts: CopyParts,
    createdBy: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (parts.prices) {
        await tx.delete(branchPrices).where(eq(branchPrices.branchId, targetBranchId));
        const source = await tx
          .select()
          .from(branchPrices)
          .where(eq(branchPrices.branchId, sourceBranchId));
        if (source.length > 0) {
          await tx.insert(branchPrices).values(
            source.map((row) => ({
              branchId: targetBranchId,
              productId: row.productId,
              variantId: row.variantId,
              modifierId: row.modifierId,
              price: row.price,
              createdBy,
            })),
          );
        }
      }
      if (parts.isEnabled) {
        // Everything is sold again first, then the source's switched-off items are copied over.
        await tx
          .update(branchProducts)
          .set({ isEnabled: true, updatedAt: new Date() })
          .where(eq(branchProducts.branchId, targetBranchId));
        const disabled = await tx
          .select({ productId: branchProducts.productId })
          .from(branchProducts)
          .where(
            and(eq(branchProducts.branchId, sourceBranchId), eq(branchProducts.isEnabled, false)),
          );
        for (const { productId } of disabled) {
          await tx
            .insert(branchProducts)
            .values({ branchId: targetBranchId, productId, isEnabled: false })
            .onConflictDoUpdate({
              target: [branchProducts.branchId, branchProducts.productId],
              set: { isEnabled: false, updatedAt: sql`now()` },
            });
        }
      }
    });
  }

  /** Marks products and options sold out at a branch (MENU-24, 32). */
  async setSoldOut(
    branchId: string,
    items: { productIds: readonly string[]; modifierIds: readonly string[] },
    since: Date | null,
    until: Date | null,
  ): Promise<void> {
    const values = { soldOutAt: since, soldOutUntil: until, updatedAt: new Date() };
    await this.db.transaction(async (tx) => {
      for (const productId of items.productIds) {
        await tx
          .insert(branchProducts)
          .values({ branchId, productId, ...values })
          .onConflictDoUpdate({
            target: [branchProducts.branchId, branchProducts.productId],
            set: values,
          });
      }
      for (const modifierId of items.modifierIds) {
        await tx
          .insert(branchModifiers)
          .values({ branchId, modifierId, ...values })
          .onConflictDoUpdate({
            target: [branchModifiers.branchId, branchModifiers.modifierId],
            set: values,
          });
      }
    });
  }
}

/** What `copy` replaces at the target branch. */
export interface CopyParts {
  prices: boolean;
  isEnabled: boolean;
}

type PriceTarget = { productId: string } | { variantId: string } | { modifierId: string };

/** Replaces the branch price of one target; `null` removes it so the shared price applies. */
async function setPrice(
  tx: Transaction,
  branchId: string,
  target: PriceTarget,
  price: number | null,
  createdBy: string,
): Promise<void> {
  const matchesTarget =
    'productId' in target
      ? eq(branchPrices.productId, target.productId)
      : 'variantId' in target
        ? eq(branchPrices.variantId, target.variantId)
        : eq(branchPrices.modifierId, target.modifierId);
  await tx.delete(branchPrices).where(and(eq(branchPrices.branchId, branchId), matchesTarget));
  if (price !== null) {
    await tx.insert(branchPrices).values({ branchId, ...target, price, createdBy });
  }
}
