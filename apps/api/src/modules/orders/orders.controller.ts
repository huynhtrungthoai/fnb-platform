import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';

import {
  createOrderSchema,
  orderDaySummaryQuerySchema,
  orderDaySummarySchema,
  orderEventSchema,
  orderListItemSchema,
  orderListQuerySchema,
  orderSchema,
  updateOrderSchema,
} from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { OrderServingService } from './order-serving.service.js';
import { OrdersService } from './orders.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Paginated } from '../../common/http/pagination.js';
import type {
  CreateOrder,
  Order,
  OrderDaySummary,
  OrderDaySummaryQuery,
  OrderEvent,
  OrderListItem,
  OrderListQuery,
  UpdateOrder,
} from '@fnb/contract';

/**
 * Orders of the POS (12). Writes need a staff session on a registered device at the branch of
 * `X-Branch-Id`; the server recomputes every total with `@fnb/pos-core`.
 */
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly serving: OrderServingService,
  ) {}

  /** M4-09: the counter called the number and handed the order to the customer. */
  @RequirePermission('order.create')
  @ZResponse(orderSchema, { summary: 'Hand an order out at the counter; a paid one completes' })
  @HttpCode(200)
  @Post(':id/hand-over')
  handOver(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Order> {
    return this.serving.handOver(onlineContext(auth, requireBranchId(auth)), id);
  }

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
  @ZResponse(orderListItemSchema, { isPage: true, summary: 'Orders of the branch (POS-40)' })
  @Get()
  list(
    @Auth() auth: AuthContext,
    @ZQuery(orderListQuerySchema) query: OrderListQuery,
  ): Promise<Paginated<OrderListItem>> {
    return this.orders.list(requireBranchId(auth), query);
  }

  /** Declared before `:id` so `day-summary` is not read as an id. */
  @RequirePermission('order.view')
  @ZResponse(orderDaySummarySchema, { summary: 'Key figures of one business day (Admin BH1)' })
  @Get('day-summary')
  daySummary(
    @Auth() auth: AuthContext,
    @ZQuery(orderDaySummaryQuerySchema) query: OrderDaySummaryQuery,
  ): Promise<OrderDaySummary> {
    return this.orders.daySummary(requireBranchId(auth), query.businessDate);
  }

  @RequirePermission('order.view')
  @ZResponse(orderEventSchema.array(), { summary: 'History of an order, oldest first' })
  @Get(':id/events')
  events(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<OrderEvent[]> {
    return this.orders.events(requireBranchId(auth), id);
  }

  @RequirePermission('order.view')
  @ZResponse(orderSchema)
  @Get(':id')
  get(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<Order> {
    return this.orders.get(requireBranchId(auth), id);
  }
}
