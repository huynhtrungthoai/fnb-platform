import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ControlQueries } from './control-queries.js';
import { ControlReportController } from './control-report.controller.js';
import { ControlReportService } from './control-report.service.js';
import { DailyReportService } from './daily-report.service.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { ProductQueries } from './product-queries.js';
import { ProductReportController } from './product-report.controller.js';
import { ProductReportService } from './product-report.service.js';
import { ReportExportController } from './report-export.controller.js';
import { ReportExportService } from './report-export.service.js';
import { ReportScopeService } from './report-scope.service.js';
import { SalesQueries } from './sales-queries.js';
import { SalesReportController } from './sales-report.controller.js';
import { SalesReportService } from './sales-report.service.js';

/**
 * Reports (plans/17-reports.md): read-only queries over the tables of orders, payments, cash and
 * inventory by stored business day. The module writes nothing; the end-of-day report (RPT-52)
 * is handed to the `notifications` module.
 */
@Module({
  imports: [BranchesModule, InventoryModule, NotificationsModule],
  controllers: [
    DashboardController,
    SalesReportController,
    ProductReportController,
    ControlReportController,
    ReportExportController,
  ],
  providers: [
    ReportScopeService,
    SalesQueries,
    ProductQueries,
    ControlQueries,
    DashboardService,
    DailyReportService,
    SalesReportService,
    ProductReportService,
    ControlReportService,
    ReportExportService,
  ],
})
export class ReportsModule {}
