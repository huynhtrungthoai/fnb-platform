import { Injectable } from '@nestjs/common';

import { BranchesService } from '../branches/branches.service.js';
import { isSoldOutAt } from './branch-menu.service.js';
import { MenuSnapshotRepository } from './menu-snapshot.repository.js';

import type { MenuSnapshot, MenuVersion, SoldOut } from '@fnb/contract';

function soldOutOf(
  mark: { soldOutAt: Date | null; soldOutUntil: Date | null } | undefined,
  now: Date,
): SoldOut | null {
  if (!mark?.soldOutAt || !isSoldOutAt(mark, now)) {
    return null;
  }
  return { since: mark.soldOutAt.toISOString(), until: mark.soldOutUntil?.toISOString() ?? null };
}

/**
 * The whole menu of a branch for POS (MENU-40). POS asks for the version first and reloads the
 * full snapshot only when it moved: a few hundred rows reload cheaper than a partial sync could
 * ever be trusted.
 */
@Injectable()
export class MenuSnapshotService {
  constructor(
    private readonly repository: MenuSnapshotRepository,
    private readonly branches: BranchesService,
  ) {}

  async version(branchId: string): Promise<MenuVersion> {
    // Also answers 404 for an unknown branch.
    await this.branches.getSettings(branchId);
    const { version, updatedAt } = await this.repository.version(branchId);
    return { branchId, version, updatedAt: updatedAt?.toISOString() ?? null };
  }

  async snapshot(branchId: string, now: Date = new Date()): Promise<MenuSnapshot> {
    await this.branches.getSettings(branchId, now);
    const rows = await this.repository.load(branchId);

    // Visible on POS: the category, and its parent for a sub-category.
    const categoryById = new Map(rows.categories.map((row) => [row.id, row]));
    const visibleCategories = rows.categories.filter((row) => {
      const parent = row.parentId ? categoryById.get(row.parentId) : undefined;
      return row.showOnPos && (row.parentId === null || (parent?.showOnPos ?? false));
    });
    const visibleCategoryIds = new Set(visibleCategories.map((row) => row.id));
    // Display order: each top-level category followed by its children, as on Admin.
    const orderedCategories = visibleCategories
      .filter((row) => row.parentId === null)
      .flatMap((row) => [row, ...visibleCategories.filter((child) => child.parentId === row.id)]);

    const branchProduct = new Map(rows.branchProducts.map((row) => [row.productId, row]));
    const branchModifier = new Map(rows.branchModifiers.map((row) => [row.modifierId, row]));
    const productPrice = new Map<string, number>();
    const variantPrice = new Map<string, number>();
    const modifierPrice = new Map<string, number>();
    for (const row of rows.branchPrices) {
      if (row.productId) productPrice.set(row.productId, row.price);
      if (row.variantId) variantPrice.set(row.variantId, row.price);
      if (row.modifierId) modifierPrice.set(row.modifierId, row.price);
    }
    const liveGroupIds = new Set(rows.groups.map((row) => row.id));

    const products = rows.products
      .filter(
        (row) =>
          visibleCategoryIds.has(row.categoryId) && (branchProduct.get(row.id)?.isEnabled ?? true),
      )
      .map((row) => {
        const variants = rows.variants.filter((variant) => variant.productId === row.id);
        return {
          id: row.id,
          categoryId: row.categoryId,
          sku: row.sku,
          name: row.name,
          nameSearch: row.nameSearch,
          description: row.description,
          imageMediaId: row.imageMediaId,
          kind: row.kind,
          // A product priced by variants or at sale has no product price, even if one was stored.
          price:
            variants.length > 0 || row.kind === 'open_price'
              ? null
              : (productPrice.get(row.id) ?? row.price),
          unit: row.unit,
          taxRatePercent: row.taxRateBps === null ? null : row.taxRateBps / 100,
          sortOrder: row.sortOrder,
          variants: variants.map((variant) => ({
            id: variant.id,
            name: variant.name,
            sku: variant.sku,
            price: variantPrice.get(variant.id) ?? variant.price,
            isDefault: variant.isDefault,
            sortOrder: variant.sortOrder,
          })),
          modifierGroupIds: rows.links
            .filter((link) => link.productId === row.id && liveGroupIds.has(link.groupId))
            .map((link) => link.groupId),
          soldOut: soldOutOf(branchProduct.get(row.id), now),
        };
      });

    const offeredGroupIds = new Set(products.flatMap((product) => product.modifierGroupIds));
    const modifierGroups = rows.groups
      .filter((group) => offeredGroupIds.has(group.id))
      .map((group) => ({
        id: group.id,
        name: group.name,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
        maxRepeat: group.maxRepeat,
        modifiers: rows.modifiers
          .filter((option) => option.groupId === group.id)
          .map((option) => ({
            id: option.id,
            name: option.name,
            priceDelta: modifierPrice.get(option.id) ?? option.priceDelta,
            isDefault: option.isDefault,
            sortOrder: option.sortOrder,
            soldOut: soldOutOf(branchModifier.get(option.id), now),
          })),
      }));

    return {
      branchId,
      version: rows.version,
      generatedAt: now.toISOString(),
      categories: orderedCategories.map((row) => ({
        id: row.id,
        parentId: row.parentId,
        name: row.name,
        imageMediaId: row.imageMediaId,
        color: row.color,
        sortOrder: row.sortOrder,
      })),
      products,
      modifierGroups,
      notePresets: rows.notePresets.map((row) => ({ id: row.id, name: row.name })),
    };
  }
}
