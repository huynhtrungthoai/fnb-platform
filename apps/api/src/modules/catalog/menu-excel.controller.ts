import { Body, Controller, Get, Post, StreamableFile } from '@nestjs/common';

import {
  menuExportQuerySchema,
  menuImportQuerySchema,
  menuImportResultSchema,
  XLSX_MEDIA_TYPE,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { AppError } from '../../common/errors/app-error.js';
import { RawResponse } from '../../common/http/response.interceptor.js';
import { ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { MenuExcelService } from './menu-excel.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { MenuExportQuery, MenuImportQuery, MenuImportResult } from '@fnb/contract';

/** Menu import and export in Excel (MENU-17, M2-14). */
@Controller('menu')
export class MenuExcelController {
  constructor(private readonly menuExcel: MenuExcelService) {}

  @RequirePermission('menu.import_export')
  @Audited('menu.export')
  @RawResponse()
  @Get('export')
  async export(@ZQuery(menuExportQuerySchema) query: MenuExportQuery): Promise<StreamableFile> {
    const bytes = await this.menuExcel.export(query.lang);
    return new StreamableFile(bytes, {
      type: XLSX_MEDIA_TYPE,
      length: bytes.length,
      disposition: 'attachment; filename="menu.xlsx"',
    });
  }

  /** The body is the raw `.xlsx` file (`Content-Type` of a workbook). */
  @RequirePermission('menu.import_export')
  @Audited('menu.import')
  @ZResponse(menuImportResultSchema, {
    summary: 'Check (preview) or write (apply) a menu workbook; apply writes nothing on errors',
  })
  @Post('import')
  import(
    @Auth() auth: AuthContext,
    @ZQuery(menuImportQuerySchema) query: MenuImportQuery,
    @Body() body: unknown,
  ): Promise<MenuImportResult> {
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new AppError('IMPORT_FILE_INVALID', 'Send the xlsx file as the raw body');
    }
    return this.menuExcel.import(body, query.mode, auth.userId);
  }
}
