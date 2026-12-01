import { Module } from '@nestjs/common';

import { CategoriesController } from './categories.controller.js';
import { CategoriesRepository } from './categories.repository.js';
import { CategoriesService } from './categories.service.js';
import { ModifierGroupsController } from './modifier-groups.controller.js';
import { ModifierGroupsRepository } from './modifier-groups.repository.js';
import { ModifierGroupsService } from './modifier-groups.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsRepository } from './products.repository.js';
import { ProductsService } from './products.service.js';

/** The menu: categories, products, options and branch prices (plans/11-menu.md). */
@Module({
  controllers: [CategoriesController, ModifierGroupsController, ProductsController],
  providers: [
    CategoriesRepository,
    CategoriesService,
    ModifierGroupsRepository,
    ModifierGroupsService,
    ProductsRepository,
    ProductsService,
  ],
})
export class CatalogModule {}
