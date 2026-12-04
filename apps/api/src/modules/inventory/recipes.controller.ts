import { Controller, Get, Put } from '@nestjs/common';

import {
  productCostSchema,
  productRecipesSchema,
  recipeHistoryQuerySchema,
  recipeOverviewItemSchema,
  recipeVersionSchema,
  saveRecipeSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { RecipesService } from './recipes.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  ProductCost,
  ProductRecipes,
  RecipeHistoryQuery,
  RecipeOverviewItem,
  RecipeVersion,
  SaveRecipe,
} from '@fnb/contract';

/** Recipes are shared by every branch: reading them needs `inventory.view` anywhere. */
const ANY_BRANCH = { branch: 'any' } as const;

/** Recipes of products, variants and options, and product cost (INV-10 → 14, M6-05). */
@Controller('inventory/recipes')
export class RecipesController {
  constructor(private readonly recipes: RecipesService) {}

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(recipeOverviewItemSchema.array(), {
    summary: 'Products and whether selling them deducts stock (INV-14)',
  })
  @Get()
  overview(): Promise<RecipeOverviewItem[]> {
    return this.recipes.overview();
  }

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(recipeVersionSchema.array(), { summary: 'Versions of one recipe, newest first' })
  @Get('history')
  history(@ZQuery(recipeHistoryQuerySchema) query: RecipeHistoryQuery): Promise<RecipeVersion[]> {
    return this.recipes.history(query);
  }

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(productRecipesSchema, { summary: 'Current recipes of a product, variants, options' })
  @Get('products/:productId')
  ofProduct(@UuidParam('productId') productId: string): Promise<ProductRecipes> {
    return this.recipes.ofProduct(productId);
  }

  @RequirePermission('inventory.view_cost')
  @ZResponse(productCostSchema, { summary: 'Cost and gross margin at the branch (INV-13)' })
  @Get('products/:productId/cost')
  cost(@Auth() auth: AuthContext, @UuidParam('productId') productId: string): Promise<ProductCost> {
    return this.recipes.cost(productId, requireBranchId(auth));
  }

  @RequirePermission('inventory.manage_recipes')
  @Audited('recipe.update')
  @ZResponse(recipeVersionSchema, { summary: 'Save a new version, effective now' })
  @Put()
  save(
    @Auth() auth: AuthContext,
    @ZBody(saveRecipeSchema) body: SaveRecipe,
  ): Promise<RecipeVersion> {
    return this.recipes.save(body, auth.userId);
  }
}
