import { Controller, Get, HttpCode, Post } from '@nestjs/common';

import {
  kitchenTicketListQuerySchema,
  kitchenTicketSchema,
  pickupBoardSchema,
  setKitchenPrioritySchema,
  setTicketItemStatusSchema,
} from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { KitchenPickupService } from './kitchen-pickup.service.js';
import { KitchenTicketsService } from './kitchen-tickets.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  KitchenTicket,
  KitchenTicketListQuery,
  PickupBoard,
  SetKitchenPriority,
  SetTicketItemStatus,
} from '@fnb/contract';

/** Kitchen tickets of the branch in `X-Branch-Id` (KDS-10 → 14, M4-08). */
@Controller('kitchen')
export class KitchenTicketsController {
  constructor(
    private readonly tickets: KitchenTicketsService,
    private readonly pickup: KitchenPickupService,
  ) {}

  @RequirePermission('kitchen.view')
  @ZResponse(pickupBoardSchema, {
    summary: 'Orders at the counter: ready to call, then still in the kitchen (KDS-24)',
  })
  @Get('pickup')
  board(@Auth() auth: AuthContext): Promise<PickupBoard> {
    return this.pickup.board(requireBranchId(auth));
  }

  @RequirePermission('kitchen.update')
  @ZResponse(kitchenTicketSchema, { summary: 'Start a ticket: waiting lines become preparing' })
  @HttpCode(200)
  @Post('tickets/:id/start')
  start(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<KitchenTicket> {
    return this.tickets.start(onlineContext(auth, requireBranchId(auth)), id);
  }

  @RequirePermission('kitchen.update')
  @ZResponse(kitchenTicketSchema, { summary: 'Finish a ticket; the counter hears when all are' })
  @HttpCode(200)
  @Post('tickets/:id/done')
  finish(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<KitchenTicket> {
    return this.tickets.finish(onlineContext(auth, requireBranchId(auth)), id);
  }

  @RequirePermission('kitchen.update')
  @Audited('kitchen_ticket.undo')
  @ZResponse(kitchenTicketSchema, { summary: 'Put a ticket finished by mistake back (KDS-25)' })
  @HttpCode(200)
  @Post('tickets/:id/undo')
  undo(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<KitchenTicket> {
    return this.tickets.undo(onlineContext(auth, requireBranchId(auth)), id);
  }

  @RequirePermission('kitchen.update')
  @ZResponse(kitchenTicketSchema, { summary: 'Move one line of a ticket (KDS-21)' })
  @HttpCode(200)
  @Post('tickets/:id/items/:itemId/status')
  setItem(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @UuidParam('itemId') itemId: string,
    @ZBody(setTicketItemStatusSchema) body: SetTicketItemStatus,
  ): Promise<KitchenTicket> {
    return this.tickets.setItem(onlineContext(auth, requireBranchId(auth)), id, itemId, body);
  }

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
