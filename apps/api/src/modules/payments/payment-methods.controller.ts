import { Controller, Get, Param, Put } from '@nestjs/common';

import {
  branchPaymentMethodSchema,
  paymentMethodSchema,
  updateBranchPaymentMethodSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { AppError } from '../../common/errors/app-error.js';
import { ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { PaymentMethodsService } from './payment-methods.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { BranchPaymentMethod, UpdateBranchPaymentMethod } from '@fnb/contract';

/** Payment methods of the branch in `X-Branch-Id` (PAY-01, 02; M3-29). */
@Controller('payment-methods')
export class PaymentMethodsController {
  constructor(private readonly methods: PaymentMethodsService) {}

  @RequirePermission('payment.manage_methods')
  @ZResponse(branchPaymentMethodSchema.array(), {
    summary: 'Every method, on or off, and its fund',
  })
  @Get()
  list(@Auth() auth: AuthContext): Promise<BranchPaymentMethod[]> {
    return this.methods.list(requireBranchId(auth));
  }

  @RequirePermission('payment.manage_methods')
  @Audited('payment_method.update')
  @ZResponse(branchPaymentMethodSchema, { summary: 'Turn a method on or off, pick its fund' })
  @Put(':method')
  update(
    @Auth() auth: AuthContext,
    @Param('method') method: string,
    @ZBody(updateBranchPaymentMethodSchema) body: UpdateBranchPaymentMethod,
  ): Promise<BranchPaymentMethod> {
    const parsed = paymentMethodSchema.safeParse(method);
    if (!parsed.success) {
      throw new AppError('VALIDATION_FAILED', 'Unknown payment method', {
        issues: [{ path: 'method', rule: 'invalid' }],
      });
    }
    return this.methods.update(requireBranchId(auth), parsed.data, body);
  }
}
