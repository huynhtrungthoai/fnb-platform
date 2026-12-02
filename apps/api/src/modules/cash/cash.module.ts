import { Module } from '@nestjs/common';

import { ApprovalsModule } from '../approvals/approvals.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { CashLedgerService } from './cash-ledger.service.js';
import { CashReportRepository } from './cash-report.repository.js';
import { CashSessionsController } from './cash-sessions.controller.js';
import { CashSessionsService } from './cash-sessions.service.js';

/** Cashier sessions, funds and the cash book (plans/14-cash.md). */
@Module({
  imports: [ApprovalsModule, BranchesModule, OrdersModule, RbacModule],
  controllers: [CashSessionsController],
  providers: [CashLedgerService, CashReportRepository, CashSessionsService],
  exports: [CashLedgerService, CashSessionsService],
})
export class CashModule {}
