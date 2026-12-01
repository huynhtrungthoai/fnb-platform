import { Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';

import {
  categorySchema,
  createCategorySchema,
  reorderCategoriesSchema,
  updateCategorySchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { CategoriesService } from './categories.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Category, CreateCategory, ReorderCategories, UpdateCategory } from '@fnb/contract';

/** The shared menu is the same at every branch: reading it needs `menu.view` at any branch. */
const ANY_BRANCH = { branch: 'any' } as const;

/** Menu categories (MENU-01 → 03). */
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(categorySchema.array(), {
    summary: 'List categories: each top-level category followed by its sub-categories',
  })
  @Get()
  list(): Promise<Category[]> {
    return this.categories.list();
  }

  @RequirePermission('menu.manage')
  @Audited('category.create')
  @ZResponse(categorySchema, { summary: 'Create a category, last among its siblings' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createCategorySchema) body: CreateCategory,
  ): Promise<Category> {
    return this.categories.create(body, auth.userId);
  }

  /** Declared before `:id` so `order` is not read as an id. */
  @RequirePermission('menu.manage')
  @Audited('category.reorder')
  @ZResponse(categorySchema.array(), { summary: 'Reorder the categories under one parent' })
  @Put('order')
  reorder(@ZBody(reorderCategoriesSchema) body: ReorderCategories): Promise<Category[]> {
    return this.categories.reorder(body);
  }

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(categorySchema)
  @Get(':id')
  get(@UuidParam() id: string): Promise<Category> {
    return this.categories.getById(id);
  }

  @RequirePermission('menu.manage')
  @Audited('category.update')
  @ZResponse(categorySchema)
  @Patch(':id')
  update(
    @UuidParam() id: string,
    @ZBody(updateCategorySchema) body: UpdateCategory,
  ): Promise<Category> {
    return this.categories.update(id, body);
  }

  @RequirePermission('menu.manage')
  @Audited('category.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@UuidParam() id: string): Promise<void> {
    return this.categories.remove(id);
  }
}
