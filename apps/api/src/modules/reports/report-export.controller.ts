import { Controller, Get, StreamableFile } from '@nestjs/common';

import { reportExportQuerySchema, XLSX_MEDIA_TYPE } from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { RawResponse } from '../../common/http/response.interceptor.js';
import { ZQuery } from '../../common/zod/zod.decorators.js';
import { ReportExportService } from './report-export.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ReportExportQuery } from '@fnb/contract';

/** Excel export of the reports (RPT-51, M7-06). */
@Controller('reports')
export class ReportExportController {
  constructor(private readonly exports: ReportExportService) {}

  /** Needs `report.export` and the permission of the report itself, checked in the service. */
  @RequirePermission('report.export')
  @RawResponse()
  @Get('export')
  async export(
    @Auth() auth: AuthContext,
    @ZQuery(reportExportQuerySchema) query: ReportExportQuery,
  ): Promise<StreamableFile> {
    const file = await this.exports.export(auth, query);
    return new StreamableFile(file.bytes, {
      type: XLSX_MEDIA_TYPE,
      length: file.bytes.length,
      disposition: `attachment; filename="${file.filename}"`,
    });
  }
}
