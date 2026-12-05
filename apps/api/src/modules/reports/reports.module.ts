import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { ControlQueries } from './control-queries.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { ProductQueries } from './product-queries.js';
import { ReportScopeService } from './report-scope.service.js';
import { SalesQueries } from './sales-queries.js';

/**
 * Reports (plans/17-reports.md): read-only queries over the tables of orders, payments, cash and
 * inventory by stored business day. The module writes nothing.
 */
@Module({
  imports: [BranchesModule],
  controllers: [DashboardController],
  providers: [ReportScopeService, SalesQueries, ProductQueries, ControlQueries, DashboardService],
})
export class ReportsModule {}
