import { Controller, Get } from '@nestjs/common';

import { controlReportSchema, reportPeriodQuerySchema } from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { ControlReportService } from './control-report.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ControlReport, ReportPeriodQuery } from '@fnb/contract';

/** Control reports (RPT-30 → 34, M7-05). */
@Controller('reports')
export class ControlReportController {
  constructor(private readonly reports: ControlReportService) {}

  @RequirePermission('report.control')
  @ZResponse(controlReportSchema, {
    summary: 'Discounts, voids, refunds, cash differences and flagged records over business days',
  })
  @Get('control')
  control(
    @Auth() auth: AuthContext,
    @ZQuery(reportPeriodQuerySchema) query: ReportPeriodQuery,
  ): Promise<ControlReport> {
    return this.reports.report(auth, query);
  }
}
