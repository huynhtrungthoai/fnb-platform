import { Controller, Get, HttpCode, Post } from '@nestjs/common';

import {
  createStockAdjustmentSchema,
  createStockIssueSchema,
  reverseStockDocumentSchema,
  stockDocumentListQuerySchema,
  stockDocumentSchema,
  stockIssueSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { Paginated } from '../../common/http/pagination.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { StockIssuesService } from './stock-issues.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateStockAdjustment,
  CreateStockIssue,
  ReverseStockDocument,
  StockDocument,
  StockDocumentListQuery,
  StockIssue,
} from '@fnb/contract';

/** Write-offs, adjustments and the stock document list of the branch (INV-23 → 25, M6-07). */
@Controller('inventory')
export class StockIssuesController {
  constructor(private readonly issues: StockIssuesService) {}

  @RequirePermission('inventory.view')
  @ZResponse(stockDocumentSchema, { isPage: true, summary: 'Stock documents, newest first' })
  @Get('documents')
  async list(
    @Auth() auth: AuthContext,
    @ZQuery(stockDocumentListQuerySchema) query: StockDocumentListQuery,
  ): Promise<Paginated<StockDocument>> {
    const { items, total } = await this.issues.list(auth, requireBranchId(auth), query);
    return new Paginated(items, total, query);
  }

  @RequirePermission('inventory.view')
  @ZResponse(stockIssueSchema)
  @Get('stock-issues/:id')
  getIssue(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<StockIssue> {
    return this.issues.get(auth, requireBranchId(auth), id, 'issue');
  }

  @RequirePermission('inventory.issue')
  @Audited('stock_issue.create')
  @ZResponse(stockIssueSchema, { summary: 'Write off stock now (XH-…, INV-23)' })
  @Post('stock-issues')
  createIssue(
    @Auth() auth: AuthContext,
    @ZBody(createStockIssueSchema) body: CreateStockIssue,
  ): Promise<StockIssue> {
    return this.issues.createIssue(auth, requireBranchId(auth), body);
  }

  @RequirePermission('inventory.issue')
  @Audited('stock_issue.reverse')
  @ZResponse(stockIssueSchema)
  @HttpCode(200)
  @Post('stock-issues/:id/reverse')
  reverseIssue(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(reverseStockDocumentSchema) body: ReverseStockDocument,
  ): Promise<StockIssue> {
    return this.issues.reverse(auth, requireBranchId(auth), id, 'issue', body.reason);
  }

  @RequirePermission('inventory.view')
  @ZResponse(stockIssueSchema)
  @Get('stock-adjustments/:id')
  getAdjustment(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<StockIssue> {
    return this.issues.get(auth, requireBranchId(auth), id, 'adjustment');
  }

  @RequirePermission('inventory.adjust')
  @Audited('stock_adjustment.create')
  @ZResponse(stockIssueSchema, { summary: 'Adjust stock now (DC-…, INV-24)' })
  @Post('stock-adjustments')
  createAdjustment(
    @Auth() auth: AuthContext,
    @ZBody(createStockAdjustmentSchema) body: CreateStockAdjustment,
  ): Promise<StockIssue> {
    return this.issues.createAdjustment(auth, requireBranchId(auth), body);
  }

  @RequirePermission('inventory.adjust')
  @Audited('stock_adjustment.reverse')
  @ZResponse(stockIssueSchema)
  @HttpCode(200)
  @Post('stock-adjustments/:id/reverse')
  reverseAdjustment(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(reverseStockDocumentSchema) body: ReverseStockDocument,
  ): Promise<StockIssue> {
    return this.issues.reverse(auth, requireBranchId(auth), id, 'adjustment', body.reason);
  }
}
