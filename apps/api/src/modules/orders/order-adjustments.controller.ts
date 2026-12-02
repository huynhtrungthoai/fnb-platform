import { Controller, Delete, Get, Headers, HttpCode, Patch, Post, Put } from '@nestjs/common';

import {
  APPROVAL_HEADER,
  createOrderReasonSchema,
  orderReasonQuerySchema,
  orderReasonSchema,
  orderSchema,
  setDiscountSchema,
  updateOrderReasonSchema,
  voidSchema,
} from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { OrderAdjustmentsService } from './order-adjustments.service.js';
import { OrderReasonsService } from './order-reasons.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateOrderReason,
  Order,
  OrderReason,
  OrderReasonQuery,
  SetDiscount,
  UpdateOrderReason,
  VoidInput,
} from '@fnb/contract';

const contextOf = (auth: AuthContext, approvalToken: string | undefined): CommandContext =>
  onlineContext(auth, requireBranchId(auth), approvalToken ? { approvalToken } : {});

/**
 * Discounts and voids (POS-10, 11, 20 → 24). A caller without the permission, or above the
 * group's limit, sends an approval token in `X-Approval-Token` (CORE-24).
 */
@Controller('orders')
export class OrderAdjustmentsController {
  constructor(private readonly adjustments: OrderAdjustmentsService) {}

  @RequirePermission('order.discount_item')
  @ZResponse(orderSchema, { summary: 'Set or remove the discount of a line (POS-10)' })
  @Put(':id/items/:itemId/discount')
  discountItem(
    @Auth() auth: AuthContext,
    @Headers(APPROVAL_HEADER) approval: string | undefined,
    @UuidParam() id: string,
    @UuidParam('itemId') itemId: string,
    @ZBody(setDiscountSchema) body: SetDiscount,
  ): Promise<Order> {
    return this.adjustments.discountItem(contextOf(auth, approval), id, itemId, body);
  }

  @RequirePermission('order.discount_order')
  @ZResponse(orderSchema, { summary: 'Set or remove the discount of the order (POS-11)' })
  @Put(':id/discount')
  discountOrder(
    @Auth() auth: AuthContext,
    @Headers(APPROVAL_HEADER) approval: string | undefined,
    @UuidParam() id: string,
    @ZBody(setDiscountSchema) body: SetDiscount,
  ): Promise<Order> {
    return this.adjustments.discountOrder(contextOf(auth, approval), id, body);
  }

  @RequirePermission('order.void_item')
  @ZResponse(orderSchema, { summary: 'Void a line sent to the kitchen (POS-21)' })
  @HttpCode(200)
  @Post(':id/items/:itemId/void')
  voidItem(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @UuidParam('itemId') itemId: string,
    @ZBody(voidSchema) body: VoidInput,
  ): Promise<Order> {
    return this.adjustments.voidItem(contextOf(auth, undefined), id, itemId, body);
  }

  @RequirePermission('order.void_order')
  @ZResponse(orderSchema, { summary: 'Void an unpaid order with a reason (POS-22)' })
  @HttpCode(200)
  @Post(':id/void')
  voidOrder(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(voidSchema) body: VoidInput,
  ): Promise<Order> {
    return this.adjustments.voidOrder(contextOf(auth, undefined), id, body);
  }

  @RequirePermission('order.create')
  @ZResponse(orderSchema, { summary: 'Throw away an unpaid draft; no permission beyond selling' })
  @HttpCode(200)
  @Post(':id/discard')
  discard(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Order> {
    return this.adjustments.discard(contextOf(auth, undefined), id);
  }
}

/** Reasons offered for voids, discounts and refunds (POS-24); edited on Admin (M3-29). */
@Controller('order-reasons')
export class OrderReasonsController {
  constructor(
    private readonly adjustments: OrderAdjustmentsService,
    private readonly reasons: OrderReasonsService,
  ) {}

  @RequirePermission('order.view')
  @ZResponse(orderReasonSchema.array())
  @Get()
  list(
    @Auth() auth: AuthContext,
    @ZQuery(orderReasonQuerySchema) query: OrderReasonQuery,
  ): Promise<OrderReason[]> {
    return this.adjustments.reasons(requireBranchId(auth), query.kind);
  }

  // M3-40: held at any branch lets the request in; the service checks the reason's own branch
  // (or the all-branches grant for a shared reason).
  @RequirePermission('order.manage_reasons', { branch: 'any' })
  @Audited('order_reason.create')
  @ZResponse(orderReasonSchema, { summary: 'Add a reason for every branch or for one (POS-24)' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createOrderReasonSchema) body: CreateOrderReason,
  ): Promise<OrderReason> {
    return this.reasons.create(auth.access, body, auth.userId);
  }

  @RequirePermission('order.manage_reasons', { branch: 'any' })
  @Audited('order_reason.update')
  @ZResponse(orderReasonSchema)
  @Patch(':id')
  update(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(updateOrderReasonSchema) body: UpdateOrderReason,
  ): Promise<OrderReason> {
    return this.reasons.update(auth.access, id, body);
  }

  @RequirePermission('order.manage_reasons', { branch: 'any' })
  @Audited('order_reason.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<void> {
    return this.reasons.remove(auth.access, id);
  }
}
