import { Module } from '@nestjs/common';

import { ApprovalsModule } from '../approvals/approvals.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { CashDrawerController } from './cash-drawer.controller.js';
import { CashDrawerService } from './cash-drawer.service.js';
import { CashLedgerService } from './cash-ledger.service.js';
import { CashReportRepository } from './cash-report.repository.js';
import { CashSessionsController } from './cash-sessions.controller.js';
import { CashSessionsService } from './cash-sessions.service.js';
import { CashbookController } from './cashbook.controller.js';
import { CashbookService } from './cashbook.service.js';

/** Cashier sessions, funds and the cash book (plans/14-cash.md). */
@Module({
  imports: [ApprovalsModule, BranchesModule, NotificationsModule, OrdersModule, RbacModule],
  controllers: [CashSessionsController, CashbookController, CashDrawerController],
  providers: [
    CashLedgerService,
    CashReportRepository,
    CashSessionsService,
    CashbookService,
    CashDrawerService,
  ],
  exports: [CashLedgerService, CashSessionsService, CashDrawerService],
})
export class CashModule {}
