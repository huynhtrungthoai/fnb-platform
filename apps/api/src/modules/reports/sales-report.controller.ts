import { Controller, Get } from '@nestjs/common';

import { salesReportQuerySchema, salesReportSchema } from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { SalesReportService } from './sales-report.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { SalesReport, SalesReportQuery } from '@fnb/contract';

/** Revenue reports (RPT-10 → 15, M7-03). */
@Controller('reports')
export class SalesReportController {
  constructor(private readonly reports: SalesReportService) {}

  @RequirePermission('report.sales')
  @ZResponse(salesReportSchema, {
    summary: 'Revenue over business days: breakdown, series, by type, method, session, hour',
  })
  @Get('sales')
  sales(
    @Auth() auth: AuthContext,
    @ZQuery(salesReportQuerySchema) query: SalesReportQuery,
  ): Promise<SalesReport> {
    return this.reports.report(auth, query);
  }
}
