import { Controller, Get, HttpCode, Post } from '@nestjs/common';

import {
  createRefundStockReturnSchema,
  refundStockReturnQuerySchema,
  refundStockStateSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { RefundStockReturnsService } from './refund-returns.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateRefundStockReturn,
  RefundStockReturnQuery,
  RefundStockState,
} from '@fnb/contract';

/** "Hoàn kho" of a refund on the Admin order detail (INV-31, 32, D-59, M6-09). */
@Controller('inventory/refund-returns')
export class RefundReturnsController {
  constructor(private readonly returns: RefundStockReturnsService) {}

  @RequirePermission('order.view')
  @ZResponse(refundStockStateSchema.array(), {
    summary: 'Whether each refund of an order went back to stock',
  })
  @Get()
  ofOrder(
    @Auth() auth: AuthContext,
    @ZQuery(refundStockReturnQuerySchema) query: RefundStockReturnQuery,
  ): Promise<RefundStockState[]> {
    return this.returns.ofOrder(auth, requireBranchId(auth), query.orderId);
  }

  @RequirePermission('inventory.adjust')
  @ZResponse(refundStockStateSchema, { summary: 'Give one refund back to stock, once' })
  @HttpCode(200)
  @Post()
  returnToStock(
    @Auth() auth: AuthContext,
    @ZBody(createRefundStockReturnSchema) body: CreateRefundStockReturn,
  ): Promise<RefundStockState> {
    return this.returns.returnToStock(auth, requireBranchId(auth), body);
  }
}
