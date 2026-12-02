import { Controller, Get, Put } from '@nestjs/common';

import { printTemplateSchema, receiptTemplateSchema } from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { PrintTemplatesService } from './print-templates.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { PrintTemplate, ReceiptTemplateSettings } from '@fnb/contract';

/** Receipt template of the branch in `X-Branch-Id` (PRINT-21 → 23, M3-32). */
@Controller('print-templates')
export class PrintTemplatesController {
  constructor(private readonly templates: PrintTemplatesService) {}

  @RequirePermission('printer.manage')
  @ZResponse(printTemplateSchema, { summary: 'The receipt template of the branch' })
  @Get('receipt')
  get(@Auth() auth: AuthContext): Promise<PrintTemplate> {
    return this.templates.get(requireBranchId(auth));
  }

  @RequirePermission('printer.manage')
  @Audited('print_template.update')
  @ZResponse(printTemplateSchema, { summary: 'Save the receipt template of the branch' })
  @Put('receipt')
  update(
    @Auth() auth: AuthContext,
    @ZBody(receiptTemplateSchema) body: ReceiptTemplateSettings,
  ): Promise<PrintTemplate> {
    return this.templates.update(requireBranchId(auth), body, auth.userId);
  }
}
