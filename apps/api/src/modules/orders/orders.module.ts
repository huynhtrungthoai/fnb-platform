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
import { OrderSettlementService } from './order-settlement.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';

/** Orders of the POS: cart, totals, discounts, voids (plans/12-pos-sales.md). */
@Module({
  imports: [ApprovalsModule, BranchesModule, CatalogModule, RealtimeModule],
  controllers: [OrdersController, OrderAdjustmentsController, OrderReasonsController],
  providers: [OrdersRepository, OrdersService, OrderAdjustmentsService, OrderSettlementService],
  exports: [OrdersService, OrderAdjustmentsService, OrderSettlementService],
})
export class OrdersModule {}
