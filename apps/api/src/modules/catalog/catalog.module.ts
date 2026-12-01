import { Module } from '@nestjs/common';

import { CategoriesController } from './categories.controller.js';
import { CategoriesRepository } from './categories.repository.js';
import { CategoriesService } from './categories.service.js';

/** The menu: categories, products, options and branch prices (plans/11-menu.md). */
@Module({
  controllers: [CategoriesController],
  providers: [CategoriesRepository, CategoriesService],
})
export class CatalogModule {}
