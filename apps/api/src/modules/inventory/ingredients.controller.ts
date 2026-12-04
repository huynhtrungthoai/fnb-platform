import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';

import {
  createIngredientGroupSchema,
  createIngredientSchema,
  ingredientGroupSchema,
  ingredientListQuerySchema,
  ingredientSchema,
  updateIngredientGroupSchema,
  updateIngredientSchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { IngredientsService } from './ingredients.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateIngredient,
  CreateIngredientGroup,
  Ingredient,
  IngredientGroup,
  IngredientListQuery,
  UpdateIngredient,
  UpdateIngredientGroup,
} from '@fnb/contract';

/** Ingredients are the same at every branch: reading them needs `inventory.view` anywhere. */
const ANY_BRANCH = { branch: 'any' } as const;

/** Ingredients, groups and purchase units (INV-01, 02, M6-02). */
@Controller('inventory')
export class IngredientsController {
  constructor(private readonly ingredients: IngredientsService) {}

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(ingredientGroupSchema.array(), { summary: 'Ingredient groups' })
  @Get('ingredient-groups')
  listGroups(): Promise<IngredientGroup[]> {
    return this.ingredients.listGroups();
  }

  @RequirePermission('inventory.manage_items')
  @Audited('ingredient_group.create')
  @ZResponse(ingredientGroupSchema)
  @Post('ingredient-groups')
  createGroup(
    @Auth() auth: AuthContext,
    @ZBody(createIngredientGroupSchema) body: CreateIngredientGroup,
  ): Promise<IngredientGroup> {
    return this.ingredients.createGroup(body, auth.userId);
  }

  @RequirePermission('inventory.manage_items')
  @Audited('ingredient_group.update')
  @ZResponse(ingredientGroupSchema)
  @Patch('ingredient-groups/:id')
  updateGroup(
    @UuidParam() id: string,
    @ZBody(updateIngredientGroupSchema) body: UpdateIngredientGroup,
  ): Promise<IngredientGroup> {
    return this.ingredients.updateGroup(id, body);
  }

  @RequirePermission('inventory.manage_items')
  @Audited('ingredient_group.delete')
  @HttpCode(204)
  @Delete('ingredient-groups/:id')
  removeGroup(@UuidParam() id: string): Promise<void> {
    return this.ingredients.removeGroup(id);
  }

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(ingredientSchema.array(), { summary: 'Ingredients with their purchase units' })
  @Get('ingredients')
  list(@ZQuery(ingredientListQuerySchema) query: IngredientListQuery): Promise<Ingredient[]> {
    return this.ingredients.list(query);
  }

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(ingredientSchema)
  @Get('ingredients/:id')
  get(@UuidParam() id: string): Promise<Ingredient> {
    return this.ingredients.get(id);
  }

  @RequirePermission('inventory.manage_items')
  @Audited('ingredient.create')
  @ZResponse(ingredientSchema)
  @Post('ingredients')
  create(
    @Auth() auth: AuthContext,
    @ZBody(createIngredientSchema) body: CreateIngredient,
  ): Promise<Ingredient> {
    return this.ingredients.create(body, auth.userId);
  }

  @RequirePermission('inventory.manage_items')
  @Audited('ingredient.update')
  @ZResponse(ingredientSchema)
  @Patch('ingredients/:id')
  update(
    @UuidParam() id: string,
    @ZBody(updateIngredientSchema) body: UpdateIngredient,
  ): Promise<Ingredient> {
    return this.ingredients.update(id, body);
  }
}
