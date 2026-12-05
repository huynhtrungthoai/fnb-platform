import { Controller, Get, HttpCode, Post } from '@nestjs/common';

import {
  closeStockCountSchema,
  createStockCountSchema,
  recordStockCountsSchema,
  stockCountListItemSchema,
  stockCountListQuerySchema,
  stockCountSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { Paginated } from '../../common/http/pagination.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { StockCountsService } from './stock-counts.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CloseStockCount,
  CreateStockCount,
  RecordStockCounts,
  StockCount,
  StockCountListItem,
  StockCountListQuery,
} from '@fnb/contract';

/** Stock counts of the branch (INV-40, 41, M6-10). */
@Controller('inventory/stock-counts')
export class StockCountsController {
  constructor(private readonly counts: StockCountsService) {}

  @RequirePermission('inventory.view')
  @ZResponse(stockCountListItemSchema, { isPage: true, summary: 'Stock counts, newest first' })
  @Get()
  async list(
    @Auth() auth: AuthContext,
    @ZQuery(stockCountListQuerySchema) query: StockCountListQuery,
  ): Promise<Paginated<StockCountListItem>> {
    const { items, total } = await this.counts.list(requireBranchId(auth), query);
    return new Paginated(items, total, query);
  }

  @RequirePermission('inventory.view')
  @ZResponse(stockCountSchema)
  @Get(':id')
  get(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<StockCount> {
    return this.counts.get(auth, requireBranchId(auth), id);
  }

  @RequirePermission('inventory.count')
  @Audited('stock_count.create')
  @ZResponse(stockCountSchema, { summary: 'Start a stock count (KK-…, INV-40)' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createStockCountSchema) body: CreateStockCount,
  ): Promise<StockCount> {
    return this.counts.create(auth, requireBranchId(auth), body);
  }

  @RequirePermission('inventory.count')
  @ZResponse(stockCountSchema, { summary: 'Record counted quantities' })
  @HttpCode(200)
  @Post(':id/counts')
  record(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(recordStockCountsSchema) body: RecordStockCounts,
  ): Promise<StockCount> {
    return this.counts.record(auth, requireBranchId(auth), id, body);
  }

  @RequirePermission('inventory.count')
  @Audited('stock_count.close')
  @ZResponse(stockCountSchema, { summary: 'Close and book the differences (DC-…, INV-41)' })
  @HttpCode(200)
  @Post(':id/close')
  close(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(closeStockCountSchema) body: CloseStockCount,
  ): Promise<StockCount> {
    return this.counts.close(auth, requireBranchId(auth), id, body);
  }

  @RequirePermission('inventory.count')
  @Audited('stock_count.cancel')
  @ZResponse(stockCountSchema)
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<StockCount> {
    return this.counts.cancel(auth, requireBranchId(auth), id);
  }
}
