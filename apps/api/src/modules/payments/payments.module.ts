import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { CashModule } from '../cash/cash.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

/** Payments and refunds of orders (plans/15-payments.md). */
@Module({
  imports: [BranchesModule, CashModule, OrdersModule],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
