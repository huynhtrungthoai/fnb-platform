import { Controller, Headers, HttpCode, Post } from '@nestjs/common';

import {
  APPROVAL_HEADER,
  deviceEventResultSchema,
  recordPrintSchema,
  recordReprintSchema,
} from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { OrderPrintsService } from './order-prints.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { DeviceEventResult, RecordPrint, RecordReprint } from '@fnb/contract';

/**
 * Prints made on the POS (D-53). The device prints by itself, online or not; these endpoints
 * only record it. The POS sends the same records through `/sync/push` (`order.print`,
 * `order.reprint`).
 */
@Controller('orders/:id')
export class OrderPrintsController {
  constructor(private readonly prints: OrderPrintsService) {}

  @RequirePermission('order.print_bill')
  @ZResponse(deviceEventResultSchema, { summary: 'Record a bill or provisional bill printed' })
  @HttpCode(200)
  @Post('prints')
  print(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(recordPrintSchema) body: RecordPrint,
  ): Promise<DeviceEventResult> {
    return this.prints.recordPrint(onlineContext(auth, requireBranchId(auth)), id, body);
  }

  @RequirePermission('order.reprint')
  @ZResponse(deviceEventResultSchema, { summary: 'Record a reprinted bill (PRINT-24)' })
  @HttpCode(200)
  @Post('reprints')
  reprint(
    @Auth() auth: AuthContext,
    @Headers(APPROVAL_HEADER) approval: string | undefined,
    @UuidParam() id: string,
    @ZBody(recordReprintSchema) body: RecordReprint,
  ): Promise<DeviceEventResult> {
    return this.prints.recordReprint(
      onlineContext(auth, requireBranchId(auth), approval ? { approvalToken: approval } : {}),
      id,
      body,
    );
  }
}
