import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { CashModule } from '../cash/cash.module.js';
import { MediaModule } from '../media/media.module.js';
import { OrderStockRelay } from '../orders/order-stock-relay.js';
import { OrdersModule } from '../orders/orders.module.js';
import { GoodsReceiptsController } from './goods-receipts.controller.js';
import { GoodsReceiptsService } from './goods-receipts.service.js';
import { IngredientsController } from './ingredients.controller.js';
import { IngredientsService } from './ingredients.service.js';
import { InventoryReportsController } from './inventory-reports.controller.js';
import { InventoryReportsService } from './inventory-reports.service.js';
import { RecipesController } from './recipes.controller.js';
import { RecipesService } from './recipes.service.js';
import { RefundReturnsController } from './refund-returns.controller.js';
import { RefundStockReturnsService } from './refund-returns.service.js';
import { SaleDeductionsService } from './sale-deductions.service.js';
import { SalesController } from './sales.controller.js';
import { StockCountsController } from './stock-counts.controller.js';
import { StockCountsService } from './stock-counts.service.js';
import { StockIssuesController } from './stock-issues.controller.js';
import { StockIssuesService } from './stock-issues.service.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { StockController } from './stock.controller.js';
import { StockService } from './stock.service.js';
import { SuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { OnModuleInit } from '@nestjs/common';

/** Ingredients, recipes, stock documents and the stock ledger (plans/16-inventory.md). */
@Module({
  imports: [BranchesModule, CashModule, MediaModule, OrdersModule],
  controllers: [
    IngredientsController,
    SuppliersController,
    StockController,
    RecipesController,
    GoodsReceiptsController,
    StockIssuesController,
    SalesController,
    RefundReturnsController,
    StockCountsController,
    InventoryReportsController,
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
    SaleDeductionsService,
    RefundStockReturnsService,
    StockCountsService,
    InventoryReportsService,
  ],
  exports: [
    IngredientsService,
    SuppliersService,
    WarehousesService,
    StockLedgerService,
    RecipesService,
    StockIssuesService,
    SaleDeductionsService,
  ],
})
export class InventoryModule implements OnModuleInit {
  constructor(
    private readonly relay: OrderStockRelay,
    private readonly deductions: SaleDeductionsService,
  ) {}

  /** Paid orders queue their stock deduction through the relay (INV-30). */
  async onModuleInit(): Promise<void> {
    this.relay.register({
      paid: (_tx, context, orderId) => {
        this.deductions.onPaid(context, orderId);
        return Promise.resolve();
      },
    });
    await this.deductions.start();
  }
}
