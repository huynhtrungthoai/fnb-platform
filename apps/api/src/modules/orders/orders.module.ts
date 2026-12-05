import { Module } from '@nestjs/common';

import { ApprovalsModule } from '../approvals/approvals.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import {
  OrderAdjustmentsController,
  OrderReasonsController,
} from './order-adjustments.controller.js';
import { OrderAdjustmentsService } from './order-adjustments.service.js';
import { OrderKitchenRelay } from './order-kitchen-relay.js';
import { OrderPrintsController } from './order-prints.controller.js';
import { OrderPrintsService } from './order-prints.service.js';
import { OrderReasonsService } from './order-reasons.service.js';
import { OrderServingService } from './order-serving.service.js';
import { OrderSettlementService } from './order-settlement.service.js';
import { OrderStockRelay } from './order-stock-relay.js';
import { OrdersController } from './orders.controller.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';

/** Orders of the POS: cart, totals, discounts, voids (plans/12-pos-sales.md). */
@Module({
  imports: [ApprovalsModule, BranchesModule, CatalogModule, RealtimeModule],
  controllers: [
    OrdersController,
    OrderAdjustmentsController,
    OrderReasonsController,
    OrderPrintsController,
  ],
  providers: [
    OrdersRepository,
    OrdersService,
    OrderAdjustmentsService,
    OrderSettlementService,
    OrderPrintsService,
    OrderReasonsService,
    OrderKitchenRelay,
    OrderStockRelay,
    OrderServingService,
  ],
  exports: [
    OrdersService,
    OrdersRepository,
    OrderAdjustmentsService,
    OrderSettlementService,
    OrderPrintsService,
    OrderKitchenRelay,
    OrderStockRelay,
    OrderServingService,
  ],
})
export class OrdersModule {}
