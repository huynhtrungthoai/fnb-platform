import { Injectable } from '@nestjs/common';

import { getBusinessDate, getBusinessDayRange } from '@fnb/utils';

import { AppError } from '../../common/errors/app-error.js';
import { AuditService } from '../audit/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { RbacService } from '../rbac/rbac.service.js';
import { BranchMenuRepository } from './branch-menu.repository.js';
import { CatalogEvents } from './catalog-events.js';

import type {
  BranchMenu,
  CopyBranchMenu,
  MarkBackInStock,
  MarkSoldOut,
  SoldOut,
  UpdateBranchMenu,
  ValidationIssue,
} from '@fnb/contract';

const invalid = (issues: ValidationIssue[], message: string): AppError =>
  new AppError('VALIDATION_FAILED', message, { issues });

/** A sold-out mark is in force while it has started and its end, if any, is still ahead. */
export function isSoldOutAt(
  mark: { soldOutAt: Date | null; soldOutUntil: Date | null },
  now: Date,
): boolean {
  return mark.soldOutAt !== null && (mark.soldOutUntil === null || mark.soldOutUntil > now);
}

function toSoldOut(
  mark: { soldOutAt: Date | null; soldOutUntil: Date | null },
  now: Date,
): SoldOut | null {
  if (!mark.soldOutAt || !isSoldOutAt(mark, now)) {
    return null;
  }
  return { since: mark.soldOutAt.toISOString(), until: mark.soldOutUntil?.toISOString() ?? null };
}

/**
 * How each branch sells the shared menu (MENU-24, 30, 31, 32): enabled or not, branch prices,
 * sold-out marks. Prices and enabled flags need `menu.price` at the branch; sold-out marks need
 * `menu.availability`. The shared menu itself is never changed here (D-41).
 */
@Injectable()
export class BranchMenuService {
  constructor(
    private readonly repository: BranchMenuRepository,
    private readonly branches: BranchesService,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
    private readonly events: CatalogEvents,
  ) {}

  /** What the branch does differently from the shared menu, sold-out marks as of `now`. */
  async get(branchId: string, now: Date = new Date()): Promise<BranchMenu> {
    // Also answers 404 for an unknown branch.
    await this.branches.getSettings(branchId, now);
    const rows = await this.repository.read(branchId);
    const productPrices = new Map(
      rows.prices.flatMap((row) => (row.productId ? [[row.productId, row.price] as const] : [])),
    );
    const modifierPrices = new Map(
      rows.prices.flatMap((row) => (row.modifierId ? [[row.modifierId, row.price] as const] : [])),
    );
    const productIds = new Set([
      ...rows.products.map((row) => row.productId),
      ...productPrices.keys(),
    ]);
    const modifierIds = new Set([
      ...rows.modifiers.map((row) => row.modifierId),
      ...modifierPrices.keys(),
    ]);
    const productRow = new Map(rows.products.map((row) => [row.productId, row]));
    const modifierRow = new Map(rows.modifiers.map((row) => [row.modifierId, row]));
    const products = [...productIds].map((productId) => {
      const row = productRow.get(productId);
      return {
        productId,
        isEnabled: row?.isEnabled ?? true,
        price: productPrices.get(productId) ?? null,
        soldOut: row ? toSoldOut(row, now) : null,
      };
    });
    const modifiers = [...modifierIds].map((modifierId) => {
      const row = modifierRow.get(modifierId);
      return {
        modifierId,
        price: modifierPrices.get(modifierId) ?? null,
        soldOut: row ? toSoldOut(row, now) : null,
      };
    });
    return {
      branchId,
      // Rows that no longer change anything (enabled, shared price, available) are left out.
      products: products.filter(
        (item) => !item.isEnabled || item.price !== null || item.soldOut !== null,
      ),
      variants: rows.prices.flatMap((row) =>
        row.variantId ? [{ variantId: row.variantId, price: row.price }] : [],
      ),
      modifiers: modifiers.filter((item) => item.price !== null || item.soldOut !== null),
    };
  }

  /** MENU-30, 31: branch prices and enabled flags, only the items listed. */
  async update(branchId: string, change: UpdateBranchMenu, userId: string): Promise<BranchMenu> {
    const before = await this.get(branchId);
    await this.assertItems(change);
    await this.repository.apply(branchId, change, userId);
    const after = await this.get(branchId);
    this.audit.describe({
      entityType: 'branch_menu',
      entityId: branchId,
      before,
      after,
      metadata: { change },
      branchId,
    });
    this.events.branchChanged(branchId);
    return after;
  }

  /**
   * MENU-24, 32: marks products and options sold out. By default until the start of the next
   * business day of the branch, after which they sell again by themselves.
   */
  async markSoldOut(
    branchId: string,
    input: MarkSoldOut,
    now: Date = new Date(),
  ): Promise<BranchMenu> {
    const settings = await this.branches.getSettings(branchId, now);
    await this.assertItems({
      products: input.productIds.map((productId) => ({ productId })),
      variants: [],
      modifiers: [],
    });
    await this.assertModifiers(input.modifierIds, 'modifierIds');
    const until =
      input.until === 'manual'
        ? null
        : getBusinessDayRange(
            getBusinessDate(now, settings.timezone, settings.dayCutoffTime),
            settings.timezone,
            settings.dayCutoffTime,
          ).end;
    await this.repository.setSoldOut(branchId, input, now, until);
    this.audit.describe({
      entityType: 'branch_menu',
      entityId: branchId,
      metadata: { ...input, until: until?.toISOString() ?? null },
      branchId,
    });
    this.events.branchChanged(branchId);
    return this.get(branchId, now);
  }

  /** Reopens products and options by hand (MENU-32). */
  async markBackInStock(branchId: string, input: MarkBackInStock): Promise<BranchMenu> {
    await this.branches.getSettings(branchId);
    await this.repository.setSoldOut(branchId, input, null, null);
    this.audit.describe({
      entityType: 'branch_menu',
      entityId: branchId,
      metadata: input,
      branchId,
    });
    this.events.branchChanged(branchId);
    return this.get(branchId);
  }

  /**
   * MENU-33: copies prices and/or selling switches from another branch. The caller must also be
   * allowed to see the source branch's menu; otherwise the copy would leak its prices.
   */
  async copyFrom(branchId: string, input: CopyBranchMenu, userId: string): Promise<BranchMenu> {
    if (input.sourceBranchId === branchId) {
      throw invalid([{ path: 'sourceBranchId', rule: 'same_branch' }], 'Copy from another branch');
    }
    if (!(await this.branches.exists(input.sourceBranchId))) {
      throw invalid([{ path: 'sourceBranchId', rule: 'not_found' }], 'Unknown source branch');
    }
    await this.rbac.assertPermission(userId, 'menu.view', input.sourceBranchId);
    const before = await this.get(branchId);
    await this.repository.copy(
      input.sourceBranchId,
      branchId,
      { prices: input.prices, isEnabled: input.isEnabled },
      userId,
    );
    const after = await this.get(branchId);
    this.audit.describe({
      entityType: 'branch_menu',
      entityId: branchId,
      before,
      after,
      metadata: { ...input },
      branchId,
    });
    this.events.branchChanged(branchId);
    return after;
  }

  /**
   * Every item exists, and a product price is only set where the shared menu has one: a product
   * with variants is priced per variant, an open-price product at sale.
   */
  private async assertItems(change: UpdateBranchMenu): Promise<void> {
    const facts = await this.repository.productFacts(change.products.map((item) => item.productId));
    const issues: ValidationIssue[] = [];
    for (const [index, item] of change.products.entries()) {
      const product = facts.get(item.productId);
      if (!product) {
        issues.push({ path: `products.${index}.productId`, rule: 'not_found' });
      } else if (item.price !== undefined && item.price !== null) {
        if (product.kind === 'open_price') {
          issues.push({ path: `products.${index}.price`, rule: 'open_price' });
        } else if (product.variantCount > 0) {
          issues.push({ path: `products.${index}.price`, rule: 'has_variants' });
        }
      }
    }
    const variants = await this.repository.existingVariantIds(
      change.variants.map((item) => item.variantId),
    );
    change.variants.forEach((item, index) => {
      if (!variants.has(item.variantId)) {
        issues.push({ path: `variants.${index}.variantId`, rule: 'not_found' });
      }
    });
    if (issues.length > 0) {
      throw invalid(issues, 'Unknown or unpriceable items');
    }
    await this.assertModifiers(
      change.modifiers.map((item) => item.modifierId),
      'modifiers',
      'modifierId',
    );
  }

  private async assertModifiers(
    ids: readonly string[],
    path: string,
    field?: string,
  ): Promise<void> {
    const existing = await this.repository.existingModifierIds(ids);
    const missing = ids.findIndex((id) => !existing.has(id));
    if (missing >= 0) {
      throw invalid(
        [{ path: field ? `${path}.${missing}.${field}` : `${path}.${missing}`, rule: 'not_found' }],
        'Unknown modifier option',
      );
    }
  }
}
