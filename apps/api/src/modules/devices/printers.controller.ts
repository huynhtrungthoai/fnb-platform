import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';

import { createPrinterSchema, printerSchema, updatePrinterSchema } from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { PrintersService } from './printers.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { CreatePrinter, Printer, UpdatePrinter } from '@fnb/contract';

/** Printers of the branch in `X-Branch-Id` (PRINT-12, M3-29); `printer.manage` (D-53). */
@Controller('printers')
export class PrintersController {
  constructor(private readonly printers: PrintersService) {}

  @RequirePermission('printer.manage')
  @ZResponse(printerSchema.array(), { summary: 'Printers declared for the branch' })
  @Get()
  list(@Auth() auth: AuthContext): Promise<Printer[]> {
    return this.printers.list(requireBranchId(auth));
  }

  @RequirePermission('printer.manage')
  @Audited('printer.create')
  @ZResponse(printerSchema, { summary: 'Declare a printer for the branch' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createPrinterSchema) body: CreatePrinter,
  ): Promise<Printer> {
    return this.printers.create(requireBranchId(auth), body, auth.userId);
  }

  @RequirePermission('printer.manage')
  @Audited('printer.update')
  @ZResponse(printerSchema)
  @Patch(':id')
  update(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(updatePrinterSchema) body: UpdatePrinter,
  ): Promise<Printer> {
    return this.printers.update(requireBranchId(auth), id, body);
  }

  @RequirePermission('printer.manage')
  @Audited('printer.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<void> {
    return this.printers.remove(requireBranchId(auth), id);
  }
}
