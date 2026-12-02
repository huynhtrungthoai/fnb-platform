import { Controller, Get, Post, Put } from '@nestjs/common';

import {
  createOrderSchema,
  orderListQuerySchema,
  orderSchema,
  orderSummarySchema,
  updateOrderSchema,
} from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { OrdersService } from './orders.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Paginated } from '../../common/http/pagination.js';
import type { CreateOrder, Order, OrderListQuery, OrderSummary, UpdateOrder } from '@fnb/contract';

/**
 * Orders of the POS (12). Writes need a staff session on a registered device at the branch of
 * `X-Branch-Id`; the server recomputes every total with `@fnb/pos-core`.
 */
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @RequirePermission('order.create')
  @ZResponse(orderSchema, { summary: 'Create a draft order made on this device (POS-01 → 08)' })
  @Post()
  create(@Auth() auth: AuthContext, @ZBody(createOrderSchema) body: CreateOrder): Promise<Order> {
    return this.orders.create(onlineContext(auth, requireBranchId(auth)), body);
  }

  @RequirePermission('order.create')
  @ZResponse(orderSchema, { summary: 'Replace the cart of a draft, unpaid order' })
  @Put(':id')
  update(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(updateOrderSchema) body: UpdateOrder,
  ): Promise<Order> {
    return this.orders.update(onlineContext(auth, requireBranchId(auth)), id, body);
  }

  @RequirePermission('order.view')
  @ZResponse(orderSummarySchema, { isPage: true, summary: 'Orders of the branch (POS-40)' })
  @Get()
  list(
    @Auth() auth: AuthContext,
    @ZQuery(orderListQuerySchema) query: OrderListQuery,
  ): Promise<Paginated<OrderSummary>> {
    return this.orders.list(requireBranchId(auth), query);
  }

  @RequirePermission('order.view')
  @ZResponse(orderSchema)
  @Get(':id')
  get(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Order> {
    return this.orders.get(requireBranchId(auth), id);
  }
}
