import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { CashModule } from '../cash/cash.module.js';
import { GoodsReceiptsController } from './goods-receipts.controller.js';
import { GoodsReceiptsService } from './goods-receipts.service.js';
import { IngredientsController } from './ingredients.controller.js';
import { IngredientsService } from './ingredients.service.js';
import { RecipesController } from './recipes.controller.js';
import { RecipesService } from './recipes.service.js';
import { StockIssuesController } from './stock-issues.controller.js';
import { StockIssuesService } from './stock-issues.service.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { StockController } from './stock.controller.js';
import { StockService } from './stock.service.js';
import { SuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';
import { WarehousesService } from './warehouses.service.js';

/** Ingredients, recipes, stock documents and the stock ledger (plans/16-inventory.md). */
@Module({
  imports: [BranchesModule, CashModule],
  controllers: [
    IngredientsController,
    SuppliersController,
    StockController,
    RecipesController,
    GoodsReceiptsController,
    StockIssuesController,
  ],
  providers: [
    IngredientsService,
    SuppliersService,
    WarehousesService,
    StockLedgerService,
    StockService,
    RecipesService,
    GoodsReceiptsService,
    StockIssuesService,
  ],
  exports: [
    IngredientsService,
    SuppliersService,
    WarehousesService,
    StockLedgerService,
    RecipesService,
    StockIssuesService,
  ],
})
export class InventoryModule {}
