import { Module } from '@nestjs/common';

import { IngredientsController } from './ingredients.controller.js';
import { IngredientsService } from './ingredients.service.js';
import { SuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';
import { WarehousesService } from './warehouses.service.js';

/** Ingredients, recipes, stock documents and the stock ledger (plans/16-inventory.md). */
@Module({
  controllers: [IngredientsController, SuppliersController],
  providers: [IngredientsService, SuppliersService, WarehousesService],
  exports: [IngredientsService, SuppliersService, WarehousesService],
})
export class InventoryModule {}
