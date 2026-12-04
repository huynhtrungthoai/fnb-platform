import { Module } from '@nestjs/common';

import { IngredientsController } from './ingredients.controller.js';
import { IngredientsService } from './ingredients.service.js';

/** Ingredients, recipes, stock documents and the stock ledger (plans/16-inventory.md). */
@Module({
  controllers: [IngredientsController],
  providers: [IngredientsService],
  exports: [IngredientsService],
})
export class InventoryModule {}
