import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { IngredientsController } from './ingredients.controller.js';
import { IngredientsService } from './ingredients.service.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { StockController } from './stock.controller.js';
import { StockService } from './stock.service.js';
import { SuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';
import { WarehousesService } from './warehouses.service.js';

/** Ingredients, recipes, stock documents and the stock ledger (plans/16-inventory.md). */
@Module({
  imports: [BranchesModule],
  controllers: [IngredientsController, SuppliersController, StockController],
  providers: [
    IngredientsService,
    SuppliersService,
    WarehousesService,
    StockLedgerService,
    StockService,
  ],
  exports: [IngredientsService, SuppliersService, WarehousesService, StockLedgerService],
})
export class InventoryModule {}
