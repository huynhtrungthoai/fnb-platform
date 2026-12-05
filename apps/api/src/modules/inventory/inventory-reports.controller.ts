import { Controller, Get } from '@nestjs/common';

import {
  consumptionVarianceSchema,
  inventoryReportQuerySchema,
  stockMovementReportSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { InventoryReportsService } from './inventory-reports.service.js';
import { canSeeCost } from './stock.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ConsumptionVariance, InventoryReportQuery, StockMovementReport } from '@fnb/contract';

/** Inventory reports of the branch (INV-45, 46, M6-16); `report.inventory` since M7-01. */
@Controller('inventory/reports')
export class InventoryReportsController {
  constructor(private readonly reports: InventoryReportsService) {}

  @RequirePermission('report.inventory')
  @ZResponse(stockMovementReportSchema, {
    summary: 'Opening, in, out and closing stock per ingredient over a period (INV-45)',
  })
  @Get('stock-movements')
  stockMovements(
    @Auth() auth: AuthContext,
    @ZQuery(inventoryReportQuerySchema) query: InventoryReportQuery,
  ): Promise<StockMovementReport> {
    const branchId = requireBranchId(auth);
    return this.reports.stockMovements(branchId, query, canSeeCost(auth, branchId));
  }

  @RequirePermission('report.inventory')
  @ZResponse(consumptionVarianceSchema, {
    summary: 'Recipe consumption against stock counts over a period (INV-46)',
  })
  @Get('consumption-variance')
  consumptionVariance(
    @Auth() auth: AuthContext,
    @ZQuery(inventoryReportQuerySchema) query: InventoryReportQuery,
  ): Promise<ConsumptionVariance> {
    const branchId = requireBranchId(auth);
    return this.reports.consumptionVariance(branchId, query, canSeeCost(auth, branchId));
  }
}
