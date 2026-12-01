import { Injectable } from '@nestjs/common';

import { checkProductPricing } from '@fnb/contract';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { Paginated } from '../../common/http/pagination.js';
import { isForeignKeyViolation, isUniqueViolation } from '../../db/errors.js';
import { AuditService } from '../audit/audit.service.js';
import { MediaService } from '../media/media.service.js';
import { RbacService } from '../rbac/rbac.service.js';
import { isSoldOutAt } from './branch-menu.service.js';
import { CatalogEvents } from './catalog-events.js';
import { CategoriesRepository } from './categories.repository.js';
import { ModifierGroupsService } from './modifier-groups.service.js';
import { ProductsRepository } from './products.repository.js';

import type { ProductRow, VariantRow, VariantValues } from './products.repository.js';
import type {
  CreateProduct,
  Product,
  ProductAtBranch,
  ProductListQuery,
  ProductVariantInput,
  UpdateProduct,
  ValidationIssue,
} from '@fnb/contract';

const toBps = (percent: number): number => Math.round(percent * 100);
const toPercent = (bps: number): number => bps / 100;

function toProduct(
  row: ProductRow,
  variants: readonly VariantRow[],
  modifierGroupIds: readonly string[],
): Product {
  return {
    id: row.id,
    categoryId: row.categoryId,
    sku: row.sku,
    name: row.name,
    description: row.description,
    imageMediaId: row.imageMediaId,
    kind: row.kind,
    price: row.price,
    unit: row.unit,
    taxRatePercent: row.taxRateBps === null ? null : toPercent(row.taxRateBps),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    variants: variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      price: variant.price,
      isDefault: variant.isDefault,
      sortOrder: variant.sortOrder,
    })),
    modifierGroupIds: [...modifierGroupIds],
    atBranch: null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const invalid = (issues: ValidationIssue[], message: string): AppError =>
  new AppError('VALIDATION_FAILED', message, { issues });

/** The first variant becomes the default when none is marked (MENU-11). */
function withDefault(variants: readonly ProductVariantInput[]): VariantValues[] {
  const hasDefault = variants.some((variant) => variant.isDefault);
  return variants.map((variant, index) => ({
    ...(variant.id ? { id: variant.id } : {}),
    name: variant.name,
    sku: variant.sku,
    price: variant.price,
    isDefault: hasDefault ? variant.isDefault : index === 0,
  }));
}

/**
 * Products and their variants (MENU-10 → 16), shared by every branch. Prices: a product with
 * variants is priced by its variants (its own `price` is stored null); an `open_price` product
 * is priced by the cashier at sale.
 */
@Injectable()
export class ProductsService {
  constructor(
    private readonly repository: ProductsRepository,
    private readonly categories: CategoriesRepository,
    private readonly modifierGroups: ModifierGroupsService,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
    private readonly events: CatalogEvents,
    private readonly media: MediaService,
  ) {}

  /**
   * MENU-18. With `branchId`, each product carries how that branch sells it; the caller must be
   * allowed to see that branch's menu.
   */
  async list(
    query: ProductListQuery,
    userId: string,
    now: Date = new Date(),
  ): Promise<Paginated<Product>> {
    if (query.branchId) {
      await this.rbac.assertPermission(userId, 'menu.view', query.branchId);
    }
    const categoryIds = query.categoryId ? await this.categoryWithChildren(query.categoryId) : null;
    const { rows, total } = await this.repository.list(query, categoryIds, now);
    const ids = rows.map((row) => row.id);
    const [variants, groups] = await Promise.all([
      this.repository.variantsOf(ids),
      this.repository.modifierGroupIdsByProduct(ids),
    ]);
    const atBranch = query.branchId
      ? await this.atBranch(
          query.branchId,
          ids,
          variants.map((variant) => variant.id),
          now,
        )
      : new Map<string, ProductAtBranch>();
    const products = rows.map((row) => ({
      ...toProduct(
        row,
        variants.filter((variant) => variant.productId === row.id),
        groups.get(row.id) ?? [],
      ),
      atBranch: atBranch.get(row.id) ?? null,
    }));
    return new Paginated(products, total, query);
  }

  async getById(id: string): Promise<Product> {
    const row = await this.requireRow(id);
    const [variants, groups] = await Promise.all([
      this.repository.variantsOf([id]),
      this.repository.modifierGroupIdsByProduct([id]),
    ]);
    return toProduct(row, variants, groups.get(id) ?? []);
  }

  async create(input: CreateProduct, createdBy: string): Promise<Product> {
    await this.assertCategory(input.categoryId);
    await this.assertMenuImage(input.imageMediaId);
    const variants = withDefault(input.variants);
    const row = await this.write(() =>
      this.repository.insert(
        {
          categoryId: input.categoryId,
          sku: input.sku,
          name: input.name,
          description: input.description,
          imageMediaId: input.imageMediaId,
          kind: input.kind,
          price: variants.length > 0 ? null : input.price,
          unit: input.unit,
          taxRateBps: input.taxRatePercent === null ? null : toBps(input.taxRatePercent),
          createdBy,
        },
        variants,
      ),
    );
    const product = await this.getById(row.id);
    // Shared menu data: the log row belongs to no branch.
    this.audit.describe({
      entityType: 'product',
      entityId: row.id,
      after: product,
      branchId: null,
    });
    this.events.sharedChanged();
    return product;
  }

  async update(id: string, input: UpdateProduct): Promise<Product> {
    const before = await this.getById(id);
    if (input.categoryId !== undefined && input.categoryId !== before.categoryId) {
      await this.assertCategory(input.categoryId);
    }
    if (input.imageMediaId !== undefined && input.imageMediaId !== before.imageMediaId) {
      await this.assertMenuImage(input.imageMediaId);
    }
    const knownIds = new Set(before.variants.map((variant) => variant.id));
    const unknown = (input.variants ?? []).findIndex(
      (variant) => variant.id !== undefined && !knownIds.has(variant.id),
    );
    if (unknown >= 0) {
      throw invalid([{ path: `variants.${unknown}.id`, rule: 'not_found' }], 'Unknown variant');
    }
    const variants = input.variants ? withDefault(input.variants) : undefined;
    const kind = input.kind ?? before.kind;
    const finalVariants = variants ?? before.variants;
    const price =
      finalVariants.length > 0 ? null : input.price === undefined ? before.price : input.price;
    // The pricing rules apply to the product as it will be, not to the patch alone.
    const issues = checkProductPricing({ kind, price, variants: finalVariants });
    if (issues.length > 0) {
      throw invalid(issues, 'Pricing rules not met');
    }
    const { variants: _variants, taxRatePercent, ...fields } = input;
    await this.write(() =>
      this.repository.update(
        id,
        {
          ...fields,
          price,
          ...(taxRatePercent === undefined
            ? {}
            : { taxRateBps: taxRatePercent === null ? null : toBps(taxRatePercent) }),
        },
        variants,
      ),
    );
    const after = await this.getById(id);
    this.audit.describe({ entityType: 'product', entityId: id, before, after, branchId: null });
    this.events.sharedChanged();
    return after;
  }

  /**
   * MENU-16: a copy with the same name, prices, variants and modifier groups. Codes are left
   * empty (they are unique) and the copy starts stopped, so it is not sold before it is edited.
   */
  async duplicate(id: string, createdBy: string): Promise<Product> {
    const source = await this.requireRow(id);
    const variants = await this.repository.variantsOf([id]);
    const row = await this.repository.insert(
      {
        categoryId: source.categoryId,
        sku: null,
        name: source.name,
        description: source.description,
        imageMediaId: source.imageMediaId,
        kind: source.kind,
        price: source.price,
        unit: source.unit,
        taxRateBps: source.taxRateBps,
        isActive: false,
        createdBy,
      },
      variants.map((variant) => ({
        name: variant.name,
        sku: null,
        price: variant.price,
        isDefault: variant.isDefault,
      })),
      (await this.repository.modifierGroupIdsByProduct([id])).get(id) ?? [],
    );
    const copy = await this.getById(row.id);
    this.audit.describe({
      entityType: 'product',
      entityId: row.id,
      after: copy,
      metadata: { sourceProductId: id },
      branchId: null,
    });
    this.events.sharedChanged();
    return copy;
  }

  /** MENU-15: stops or resumes selling everywhere; past orders are not affected. */
  async setActive(id: string, isActive: boolean): Promise<Product> {
    const before = await this.getById(id);
    await this.repository.update(id, { isActive }, undefined);
    const after = await this.getById(id);
    this.audit.describe({ entityType: 'product', entityId: id, before, after, branchId: null });
    this.events.sharedChanged();
    return after;
  }

  /** MENU-23: the modifier groups the product offers, in order. */
  async setModifierGroups(id: string, groupIds: readonly string[]): Promise<Product> {
    const before = await this.getById(id);
    const duplicate = groupIds.findIndex((groupId, index) => groupIds.indexOf(groupId) !== index);
    if (duplicate >= 0) {
      throw invalid([{ path: `groupIds.${duplicate}`, rule: 'duplicate' }], 'Group listed twice');
    }
    await this.modifierGroups.assertExist(groupIds);
    await this.repository.setModifierGroups(id, groupIds);
    const after = await this.getById(id);
    this.audit.describe({ entityType: 'product', entityId: id, before, after, branchId: null });
    this.events.sharedChanged();
    return after;
  }

  /** Soft delete: the product leaves the menu; orders keep their snapshot of it. */
  async remove(id: string): Promise<void> {
    const before = await this.getById(id);
    await this.repository.softDelete(id);
    this.audit.describe({ entityType: 'product', entityId: id, before, branchId: null });
    this.events.sharedChanged();
  }

  /** How a branch sells each product of a page; products without branch rows sell as shared. */
  private async atBranch(
    branchId: string,
    productIds: readonly string[],
    variantIds: readonly string[],
    now: Date,
  ): Promise<Map<string, ProductAtBranch>> {
    const { settings, prices } = await this.repository.atBranch(branchId, productIds, variantIds);
    const variantOwner = new Map<string, string>();
    for (const variant of await this.repository.variantsOf(productIds)) {
      variantOwner.set(variant.id, variant.productId);
    }
    const result = new Map<string, ProductAtBranch>(
      productIds.map((id) => [
        id,
        { isEnabled: true, price: null, variantPrices: {}, soldOut: null },
      ]),
    );
    for (const row of settings) {
      const entry = result.get(row.productId);
      if (entry) {
        entry.isEnabled = row.isEnabled;
        entry.soldOut =
          row.soldOutAt && isSoldOutAt(row, now)
            ? { since: row.soldOutAt.toISOString(), until: row.soldOutUntil?.toISOString() ?? null }
            : null;
      }
    }
    for (const row of prices) {
      if (row.productId) {
        const entry = result.get(row.productId);
        if (entry) entry.price = row.price;
      } else if (row.variantId) {
        const entry = result.get(variantOwner.get(row.variantId) ?? '');
        if (entry) entry.variantPrices[row.variantId] = row.price;
      }
    }
    return result;
  }

  private async requireRow(id: string): Promise<ProductRow> {
    const row = await this.repository.findById(id);
    if (!row) {
      throw notFound('product', id);
    }
    return row;
  }

  private async assertCategory(categoryId: string): Promise<void> {
    if (!(await this.categories.findById(categoryId))) {
      throw invalid([{ path: 'categoryId', rule: 'not_found' }], 'Category does not exist');
    }
  }

  /** A product photo must be an image uploaded for the menu (`menu_image`), not another one. */
  private async assertMenuImage(id: string | null): Promise<void> {
    if (id !== null && !(await this.media.isOfPurpose(id, 'menu_image'))) {
      throw invalid([{ path: 'imageMediaId', rule: 'not_found' }], 'Not a menu image');
    }
  }

  /** A category and its sub-categories; empty when the category does not exist. */
  private async categoryWithChildren(categoryId: string): Promise<string[]> {
    if (!(await this.categories.findById(categoryId))) {
      return [];
    }
    const children = await this.categories.children(categoryId);
    return [categoryId, ...children.map((child) => child.id)];
  }

  /** Turns a taken code and a missing image into business errors. */
  private async write<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('SKU_TAKEN', 'Product or variant code is taken', { cause: error });
      }
      if (isForeignKeyViolation(error)) {
        throw invalid([{ path: 'imageMediaId', rule: 'not_found' }], 'Image does not exist');
      }
      throw error;
    }
  }
}
