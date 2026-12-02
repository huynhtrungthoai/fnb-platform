import { Controller, HttpCode, Post } from '@nestjs/common';

import { deviceEventResultSchema, recordDrawerOpeningSchema } from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { CashDrawerService } from './cash-drawer.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { DeviceEventResult, RecordDrawerOpening } from '@fnb/contract';

/** Drawer opened without a sale on the POS (PRINT-07, D-53); also `cash_drawer.open` offline. */
@Controller('cash-drawer')
export class CashDrawerController {
  constructor(private readonly drawer: CashDrawerService) {}

  @RequirePermission('order.open_drawer')
  @ZResponse(deviceEventResultSchema, { summary: 'Record the drawer opened without a sale' })
  @HttpCode(200)
  @Post('openings')
  open(
    @Auth() auth: AuthContext,
    @ZBody(recordDrawerOpeningSchema) body: RecordDrawerOpening,
  ): Promise<DeviceEventResult> {
    return this.drawer.recordOpening(onlineContext(auth, requireBranchId(auth)), body);
  }
}
