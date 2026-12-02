import { Controller, Get, Post } from '@nestjs/common';

import { createPaymentSchema, orderSchema, paymentSchema } from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { PaymentsService } from './payments.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { CreatePayment, Order, Payment } from '@fnb/contract';

/** Payments of an order (PAY-01 → 05, POS-30, 31). */
@Controller('orders/:id/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @RequirePermission('payment.take')
  @ZResponse(orderSchema, {
    summary: 'Take one payment; paid in full, the order goes to the kitchen',
  })
  @Post()
  take(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(createPaymentSchema) body: CreatePayment,
  ): Promise<Order> {
    return this.payments.take(onlineContext(auth, requireBranchId(auth)), id, body);
  }

  @RequirePermission('order.view')
  @ZResponse(paymentSchema.array())
  @Get()
  list(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Payment[]> {
    return this.payments.list(requireBranchId(auth), id);
  }
}
