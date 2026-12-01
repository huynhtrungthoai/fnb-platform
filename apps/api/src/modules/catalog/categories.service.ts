import { Injectable } from '@nestjs/common';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { isForeignKeyViolation } from '../../db/errors.js';
import { AuditService } from '../audit/audit.service.js';
import { MediaService } from '../media/media.service.js';
import { CatalogEvents } from './catalog-events.js';
import { CategoriesRepository } from './categories.repository.js';

import type { CategoryRow, CategoryWithCount } from './categories.repository.js';
import type { Category, CreateCategory, ReorderCategories, UpdateCategory } from '@fnb/contract';

function toCategory(row: CategoryWithCount): Category {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    imageMediaId: row.imageMediaId,
    color: row.color,
    sortOrder: row.sortOrder,
    showOnPos: row.showOnPos,
    showOnline: row.showOnline,
    productCount: row.productCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const invalid = (path: string, rule: string, message: string): AppError =>
  new AppError('VALIDATION_FAILED', message, { issues: [{ path, rule }] });

/**
 * Menu categories (MENU-01 → 03), shared by every branch. One level of sub-categories: a parent
 * is always a top-level category, and a category with children cannot move under another.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly repository: CategoriesRepository,
    private readonly audit: AuditService,
    private readonly events: CatalogEvents,
    private readonly media: MediaService,
  ) {}

  /** Every category in display order: each top-level category followed by its children. */
  async list(): Promise<Category[]> {
    const rows = await this.repository.list();
    const childrenOf = new Map<string, CategoryWithCount[]>();
    for (const row of rows) {
      if (row.parentId) {
        childrenOf.set(row.parentId, [...(childrenOf.get(row.parentId) ?? []), row]);
      }
    }
    return rows
      .filter((row) => row.parentId === null)
      .flatMap((row) => [row, ...(childrenOf.get(row.id) ?? [])])
      .map(toCategory);
  }

  async getById(id: string): Promise<Category> {
    const row = await this.requireRow(id);
    return toCategory({ ...row, productCount: await this.repository.countLiveProducts(id) });
  }

  async create(input: CreateCategory, createdBy: string): Promise<Category> {
    if (input.parentId) {
      await this.assertParent(input.parentId, null);
    }
    await this.assertMenuImage(input.imageMediaId);
    const row = await this.withImageCheck(() =>
      this.repository.insert({
        name: input.name,
        parentId: input.parentId,
        imageMediaId: input.imageMediaId,
        color: input.color,
        showOnPos: input.showOnPos,
        showOnline: input.showOnline,
        createdBy,
      }),
    );
    const category = toCategory({ ...row, productCount: 0 });
    // Shared menu data: the log row belongs to no branch.
    this.audit.describe({
      entityType: 'category',
      entityId: row.id,
      after: category,
      branchId: null,
    });
    this.events.sharedChanged();
    return category;
  }

  async update(id: string, input: UpdateCategory): Promise<Category> {
    const before = await this.getById(id);
    if (input.imageMediaId !== undefined && input.imageMediaId !== before.imageMediaId) {
      await this.assertMenuImage(input.imageMediaId);
    }
    const isMoving = input.parentId !== undefined && input.parentId !== before.parentId;
    let sortOrder: number | undefined;
    if (isMoving) {
      if (input.parentId) {
        await this.assertParent(input.parentId, id);
      }
      // A moved category goes last among its new siblings.
      const siblings = await this.repository.children(input.parentId ?? null);
      sortOrder = siblings.length === 0 ? 0 : Math.max(...siblings.map((row) => row.sortOrder)) + 1;
    }
    await this.withImageCheck(() =>
      this.repository.update(id, { ...input, ...(sortOrder === undefined ? {} : { sortOrder }) }),
    );
    const after = await this.getById(id);
    this.audit.describe({ entityType: 'category', entityId: id, before, after, branchId: null });
    this.events.sharedChanged();
    return after;
  }

  /**
   * Soft-deletes an empty category. Products and sub-categories must be moved or deleted first,
   * so nothing on sale silently loses its category.
   */
  async remove(id: string): Promise<void> {
    const before = await this.getById(id);
    const children = await this.repository.children(id);
    if (before.productCount > 0 || children.length > 0) {
      throw new AppError('CATEGORY_NOT_EMPTY', 'Category still has products or children', {
        params: { productCount: before.productCount, childCount: children.length },
      });
    }
    await this.repository.softDelete(id);
    this.audit.describe({ entityType: 'category', entityId: id, before, branchId: null });
    this.events.sharedChanged();
  }

  /** MENU-02: the new order of every category under one parent. */
  async reorder(input: ReorderCategories): Promise<Category[]> {
    if (input.parentId) {
      await this.requireRow(input.parentId);
    }
    const siblings = await this.repository.children(input.parentId);
    const expected = new Set(siblings.map((row) => row.id));
    const given = new Set(input.categoryIds);
    const isSameSet =
      given.size === input.categoryIds.length &&
      given.size === expected.size &&
      [...given].every((id) => expected.has(id));
    if (!isSameSet) {
      // A stale screen (someone added or moved a category meanwhile) must reload first.
      throw invalid('categoryIds', 'mismatch', 'The list must hold exactly the sibling categories');
    }
    await this.repository.reorder(input.categoryIds);
    this.audit.describe({
      entityType: 'category',
      ...(input.parentId ? { entityId: input.parentId } : {}),
      before: siblings.map((row) => row.id),
      after: input.categoryIds,
      branchId: null,
    });
    this.events.sharedChanged();
    return this.list();
  }

  private async requireRow(id: string): Promise<CategoryRow> {
    const row = await this.repository.findById(id);
    if (!row) {
      throw notFound('category', id);
    }
    return row;
  }

  /** MENU-03: the parent is a live top-level category, and `movingId` has no children. */
  private async assertParent(parentId: string, movingId: string | null): Promise<void> {
    if (parentId === movingId) {
      throw invalid('parentId', 'self', 'A category cannot be its own parent');
    }
    const parent = await this.repository.findById(parentId);
    if (!parent) {
      throw invalid('parentId', 'not_found', 'Parent category does not exist');
    }
    if (parent.parentId !== null) {
      throw invalid('parentId', 'max_depth', 'Only one level of sub-categories');
    }
    if (movingId && (await this.repository.children(movingId)).length > 0) {
      throw invalid('parentId', 'max_depth', 'A category with children cannot become a child');
    }
  }

  /** A category photo must be an image uploaded for the menu (`menu_image`). */
  private async assertMenuImage(id: string | null): Promise<void> {
    if (id !== null && !(await this.media.isOfPurpose(id, 'menu_image'))) {
      throw invalid('imageMediaId', 'not_found', 'Not a menu image');
    }
  }

  /** Turns a missing image (foreign key) into a validation error on `imageMediaId`. */
  private async withImageCheck<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw invalid('imageMediaId', 'not_found', 'Image does not exist');
      }
      throw error;
    }
  }
}
