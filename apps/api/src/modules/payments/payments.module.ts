import { Module } from '@nestjs/common';

import { ApprovalsModule } from '../approvals/approvals.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { CashModule } from '../cash/cash.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentMethodsController } from './payment-methods.controller.js';
import { PaymentMethodsService } from './payment-methods.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { RefundsController } from './refunds.controller.js';
import { RefundsService } from './refunds.service.js';

/** Payments and refunds of orders (plans/15-payments.md). */
@Module({
  imports: [ApprovalsModule, BranchesModule, CashModule, OrdersModule],
  controllers: [PaymentsController, RefundsController, PaymentMethodsController],
  providers: [PaymentsService, RefundsService, PaymentMethodsService],
  exports: [PaymentsService, RefundsService],
})
export class PaymentsModule {}
