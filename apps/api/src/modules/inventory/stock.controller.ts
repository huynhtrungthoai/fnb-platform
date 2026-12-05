import { Controller, Get, Put } from '@nestjs/common';

import {
  branchMinStockSchema,
  setBranchMinStockSchema,
  stockCardQuerySchema,
  stockCardSchema,
  stockQuerySchema,
  stockRowSchema,
  stockValueSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { canSeeCost, StockService } from './stock.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  BranchMinStock,
  SetBranchMinStock,
  StockCard,
  StockCardQuery,
  StockQuery,
  StockRow,
  StockValue,
} from '@fnb/contract';

/** Stock on hand, stock value and stock cards (INV-42 → 44, M6-04). */
@Controller('inventory')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @RequirePermission('inventory.view', { branch: 'any' })
  @ZResponse(stockRowSchema.array(), {
    summary: 'Stock of every ingredient at the branches the caller sees (INV-42, 44)',
  })
  @Get('stock')
  overview(
    @Auth() auth: AuthContext,
    @ZQuery(stockQuerySchema) query: StockQuery,
  ): Promise<StockRow[]> {
    return this.stock.overview(auth, query);
  }

  @RequirePermission('inventory.view_cost')
  @ZResponse(stockValueSchema, { summary: 'Stock value of the branch (INV-42)' })
  @Get('stock/value')
  value(@Auth() auth: AuthContext): Promise<StockValue> {
    return this.stock.value(requireBranchId(auth));
  }

  @RequirePermission('inventory.view')
  @ZResponse(stockCardSchema, { summary: 'Stock card of an ingredient at the branch (INV-43)' })
  @Get('stock-card')
  card(
    @Auth() auth: AuthContext,
    @ZQuery(stockCardQuerySchema) query: StockCardQuery,
  ): Promise<StockCard> {
    const branchId = requireBranchId(auth);
    return this.stock.card(branchId, query, canSeeCost(auth, branchId));
  }

  // D-69: `inventory.receive` at the branch or `inventory.manage_items`; the service checks both.
  @RequirePermission('inventory.view')
  @Audited('ingredient.branch_min_stock')
  @ZResponse(branchMinStockSchema, {
    summary: 'Set the minimum stock of an ingredient at the branch (INV-44, M6-15)',
  })
  @Put('stock/min-stock')
  setMinStock(
    @Auth() auth: AuthContext,
    @ZBody(setBranchMinStockSchema) input: SetBranchMinStock,
  ): Promise<BranchMinStock> {
    return this.stock.setBranchMinStock(auth, requireBranchId(auth), input);
  }
}
