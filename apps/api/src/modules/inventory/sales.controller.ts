import { Controller, Get } from '@nestjs/common';

import { saleCostSchema } from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZResponse } from '../../common/zod/zod.decorators.js';
import { SaleDeductionsService } from './sale-deductions.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { SaleCost } from '@fnb/contract';

/** Cost of goods of paid orders (INV-34, M6-08). */
@Controller('inventory/sale-costs')
export class SalesController {
  constructor(private readonly deductions: SaleDeductionsService) {}

  @RequirePermission('inventory.view_cost')
  @ZResponse(saleCostSchema, { summary: 'Cost of goods of an order, per line (INV-34)' })
  @Get(':orderId')
  cost(@Auth() auth: AuthContext, @UuidParam('orderId') orderId: string): Promise<SaleCost> {
    return this.deductions.cost(requireBranchId(auth), orderId);
  }
}
