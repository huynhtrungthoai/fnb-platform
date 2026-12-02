import { Controller, Get, Headers, Post } from '@nestjs/common';

import { APPROVAL_HEADER, createRefundSchema, orderSchema, refundSchema } from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { RefundsService } from './refunds.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { CreateRefund, Order, Refund } from '@fnb/contract';

/** Refunds of an order (POS-23, PAY-20, 22). */
@Controller('orders/:id/refunds')
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @RequirePermission('order.refund')
  @ZResponse(orderSchema, { summary: 'Give back all or part of a paid order, in cash' })
  @Post()
  refund(
    @Auth() auth: AuthContext,
    @Headers(APPROVAL_HEADER) approval: string | undefined,
    @UuidParam() id: string,
    @ZBody(createRefundSchema) body: CreateRefund,
  ): Promise<Order> {
    const context = onlineContext(
      auth,
      requireBranchId(auth),
      approval ? { approvalToken: approval } : {},
    );
    return this.refunds.refund(context, id, body);
  }

  @RequirePermission('order.view')
  @ZResponse(refundSchema.array())
  @Get()
  list(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Refund[]> {
    return this.refunds.list(requireBranchId(auth), id);
  }
}
