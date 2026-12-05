import { Controller, Get } from '@nestjs/common';

import {
  productMarginReportSchema,
  productReportSchema,
  reportPeriodQuerySchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { ProductReportService } from './product-report.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ProductMarginReport, ProductReport, ReportPeriodQuery } from '@fnb/contract';

/** Product reports (RPT-20 → 23, M7-04); margins need `report.view_cost`. */
@Controller('reports')
export class ProductReportController {
  constructor(private readonly reports: ProductReportService) {}

  @RequirePermission('report.products')
  @ZResponse(productReportSchema, {
    summary: 'Best and slow sellers, categories, options and margins over business days',
  })
  @Get('products')
  products(
    @Auth() auth: AuthContext,
    @ZQuery(reportPeriodQuerySchema) query: ReportPeriodQuery,
  ): Promise<ProductReport> {
    return this.reports.report(auth, query);
  }

  @RequirePermission('report.view_cost')
  @ZResponse(productMarginReportSchema, {
    summary: 'Gross margin by product from the cost of goods of the sale (RPT-23)',
  })
  @Get('products/margins')
  margins(
    @Auth() auth: AuthContext,
    @ZQuery(reportPeriodQuerySchema) query: ReportPeriodQuery,
  ): Promise<ProductMarginReport> {
    return this.reports.margins(auth, query);
  }
}
