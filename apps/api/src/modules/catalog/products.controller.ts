import { Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';

import {
  createProductSchema,
  productListQuerySchema,
  productSchema,
  setProductModifierGroupsSchema,
  updateProductSchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { ProductsService } from './products.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Paginated } from '../../common/http/pagination.js';
import type {
  CreateProduct,
  Product,
  ProductListQuery,
  SetProductModifierGroups,
  UpdateProduct,
} from '@fnb/contract';

/** The shared menu is the same at every branch: reading it needs `menu.view` at any branch. */
const ANY_BRANCH = { branch: 'any' } as const;

/** Products and variants (MENU-10 → 16). */
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(productSchema, { isPage: true, summary: 'Search and filter products (MENU-18)' })
  @Get()
  list(
    @Auth() auth: AuthContext,
    @ZQuery(productListQuerySchema) query: ProductListQuery,
  ): Promise<Paginated<Product>> {
    return this.products.list(query, auth.userId);
  }

  @RequirePermission('menu.manage')
  @Audited('product.create')
  @ZResponse(productSchema, { summary: 'Create a product with its variants' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createProductSchema) body: CreateProduct,
  ): Promise<Product> {
    return this.products.create(body, auth.userId);
  }

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(productSchema)
  @Get(':id')
  get(@UuidParam() id: string): Promise<Product> {
    return this.products.getById(id);
  }

  @RequirePermission('menu.manage')
  @Audited('product.update')
  @ZResponse(productSchema, {
    summary: 'Edit a product; `variants`, when sent, is the full list of variants',
  })
  @Patch(':id')
  update(
    @UuidParam() id: string,
    @ZBody(updateProductSchema) body: UpdateProduct,
  ): Promise<Product> {
    return this.products.update(id, body);
  }

  @RequirePermission('menu.manage')
  @Audited('product.set_modifier_groups')
  @ZResponse(productSchema, { summary: 'Set the modifier groups a product offers, in order' })
  @Put(':id/modifier-groups')
  setModifierGroups(
    @UuidParam() id: string,
    @ZBody(setProductModifierGroupsSchema) body: SetProductModifierGroups,
  ): Promise<Product> {
    return this.products.setModifierGroups(id, body.groupIds);
  }

  @RequirePermission('menu.manage')
  @Audited('product.duplicate')
  @ZResponse(productSchema, { summary: 'Copy a product; the copy starts stopped (MENU-16)' })
  @Post(':id/duplicate')
  duplicate(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Product> {
    return this.products.duplicate(id, auth.userId);
  }

  @RequirePermission('menu.manage')
  @Audited('product.deactivate')
  @ZResponse(productSchema, { summary: 'Stop selling for good (MENU-15)' })
  @HttpCode(200)
  @Post(':id/deactivate')
  deactivate(@UuidParam() id: string): Promise<Product> {
    return this.products.setActive(id, false);
  }

  @RequirePermission('menu.manage')
  @Audited('product.activate')
  @ZResponse(productSchema)
  @HttpCode(200)
  @Post(':id/activate')
  activate(@UuidParam() id: string): Promise<Product> {
    return this.products.setActive(id, true);
  }

  @RequirePermission('menu.manage')
  @Audited('product.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@UuidParam() id: string): Promise<void> {
    return this.products.remove(id);
  }
}
