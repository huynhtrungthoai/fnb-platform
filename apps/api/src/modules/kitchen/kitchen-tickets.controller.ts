import { Controller, Get, HttpCode, Post } from '@nestjs/common';

import {
  kitchenTicketListQuerySchema,
  kitchenTicketSchema,
  setKitchenPrioritySchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { KitchenTicketsService } from './kitchen-tickets.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { KitchenTicket, KitchenTicketListQuery, SetKitchenPriority } from '@fnb/contract';

/** Kitchen tickets of the branch in `X-Branch-Id` (KDS-10 → 14, M4-08). */
@Controller('kitchen')
export class KitchenTicketsController {
  constructor(private readonly tickets: KitchenTicketsService) {}

  @RequirePermission('kitchen.view')
  @ZResponse(kitchenTicketSchema.array(), {
    summary: 'Tickets of the branch: open ones oldest first, or finished ones newest first',
  })
  @Get('tickets')
  list(
    @Auth() auth: AuthContext,
    @ZQuery(kitchenTicketListQuerySchema) query: KitchenTicketListQuery,
  ): Promise<KitchenTicket[]> {
    return this.tickets.list(requireBranchId(auth), query);
  }

  /** The seller rushes or holds an order the customer asks about (KDS-12). */
  @RequirePermission('order.create')
  @ZResponse(kitchenTicketSchema.array(), {
    summary: 'Set the priority of an order in the kitchen',
  })
  @HttpCode(200)
  @Post('orders/:orderId/priority')
  setPriority(
    @Auth() auth: AuthContext,
    @UuidParam('orderId') orderId: string,
    @ZBody(setKitchenPrioritySchema) body: SetKitchenPriority,
  ): Promise<KitchenTicket[]> {
    return this.tickets.setPriority(requireBranchId(auth), orderId, body.priority);
  }
}
