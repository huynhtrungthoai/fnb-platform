import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import {
  branchModifiers,
  branchPrices,
  branchProducts,
  catalogVersions,
  categories,
  modifierGroups,
  modifiers,
  notePresets,
  productModifierGroups,
  products,
  productVariants,
} from './schema.js';

import type { Database } from '../../db/database.js';

/** Every row the snapshot of one branch is built from, read at one point in time. */
export interface SnapshotRows {
  version: number;
  categories: (typeof categories.$inferSelect)[];
  products: (typeof products.$inferSelect)[];
  variants: (typeof productVariants.$inferSelect)[];
  groups: (typeof modifierGroups.$inferSelect)[];
  modifiers: (typeof modifiers.$inferSelect)[];
  links: (typeof productModifierGroups.$inferSelect)[];
  branchProducts: (typeof branchProducts.$inferSelect)[];
  branchModifiers: (typeof branchModifiers.$inferSelect)[];
  branchPrices: (typeof branchPrices.$inferSelect)[];
  notePresets: (typeof notePresets.$inferSelect)[];
}

/** Reads the menu of a branch for POS (MENU-40). */
@Injectable()
export class MenuSnapshotRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async version(branchId: string): Promise<{ version: number; updatedAt: Date | null }> {
    const [row] = await this.db
      .select({ version: catalogVersions.version, updatedAt: catalogVersions.updatedAt })
      .from(catalogVersions)
      .where(eq(catalogVersions.branchId, branchId));
    // A branch the menu never changed for yet has no row: version 0.
    return { version: row?.version ?? 0, updatedAt: row?.updatedAt ?? null };
  }

  /**
   * Live rows only, in display order. One repeatable-read transaction: the rows and the version
   * belong to the same moment, so a POS never stores a menu under the wrong version.
   */
  load(branchId: string): Promise<SnapshotRows> {
    return this.db.transaction(
      async (tx) => {
        const [versionRow] = await tx
          .select({ version: catalogVersions.version })
          .from(catalogVersions)
          .where(eq(catalogVersions.branchId, branchId));
        const [
          categoryRows,
          productRows,
          variantRows,
          groupRows,
          modifierRows,
          linkRows,
          branchProductRows,
          branchModifierRows,
          priceRows,
          presetRows,
        ] = await Promise.all([
          tx
            .select()
            .from(categories)
            .where(isNull(categories.deletedAt))
            .orderBy(asc(categories.sortOrder), asc(categories.createdAt)),
          tx
            .select()
            .from(products)
            .where(and(isNull(products.deletedAt), eq(products.isActive, true)))
            .orderBy(asc(products.sortOrder), asc(products.createdAt)),
          tx
            .select()
            .from(productVariants)
            .where(isNull(productVariants.deletedAt))
            .orderBy(asc(productVariants.sortOrder), asc(productVariants.createdAt)),
          tx.select().from(modifierGroups).where(isNull(modifierGroups.deletedAt)),
          tx
            .select()
            .from(modifiers)
            .where(isNull(modifiers.deletedAt))
            .orderBy(asc(modifiers.sortOrder), asc(modifiers.createdAt)),
          tx.select().from(productModifierGroups).orderBy(asc(productModifierGroups.sortOrder)),
          tx.select().from(branchProducts).where(eq(branchProducts.branchId, branchId)),
          tx.select().from(branchModifiers).where(eq(branchModifiers.branchId, branchId)),
          tx.select().from(branchPrices).where(eq(branchPrices.branchId, branchId)),
          tx
            .select()
            .from(notePresets)
            .where(and(isNull(notePresets.deletedAt), eq(notePresets.isActive, true)))
            .orderBy(asc(notePresets.sortOrder), asc(notePresets.createdAt)),
        ]);
        return {
          version: versionRow?.version ?? 0,
          categories: categoryRows,
          products: productRows,
          variants: variantRows,
          groups: groupRows,
          modifiers: modifierRows,
          links: linkRows,
          branchProducts: branchProductRows,
          branchModifiers: branchModifierRows,
          branchPrices: priceRows,
          notePresets: presetRows,
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}
