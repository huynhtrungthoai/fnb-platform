import { Injectable } from '@nestjs/common';

import { permissionDenied } from '../rbac/rbac.service.js';
import { ProductQueries } from './product-queries.js';
import { ReportScopeService } from './report-scope.service.js';
import { SalesReportService } from './sales-report.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ProductMarginReport, ProductReport, ReportPeriodQuery } from '@fnb/contract';

/** The product report (RPT-20 → 23, M7-04). */
@Injectable()
export class ProductReportService {
  constructor(
    private readonly scope: ReportScopeService,
    private readonly periods: SalesReportService,
    private readonly products: ProductQueries,
  ) {}

  async report(auth: AuthContext, query: ReportPeriodQuery): Promise<ProductReport> {
    const { branches, filter } = await this.periods.filterOf(auth, query, 'report.products');
    const [products, modifiers] = await Promise.all([
      this.products.products(filter),
      this.products.modifiers(filter),
    ]);
    return {
      from: query.from,
      to: query.to,
      branches,
      products,
      categories: await this.products.categories(products),
      modifiers,
    };
  }

  /**
   * RPT-23: margins. The guard checked `report.view_cost` at the working branch; every branch
   * covered also needs `report.products` and `report.view_cost`.
   */
  async margins(auth: AuthContext, query: ReportPeriodQuery): Promise<ProductMarginReport> {
    const { branches, filter } = await this.periods.filterOf(auth, query, 'report.products');
    if (!this.scope.holdsAt(auth, 'report.view_cost', filter.branchIds)) {
      throw permissionDenied('report.view_cost');
    }
    return {
      from: query.from,
      to: query.to,
      branches,
      rows: await this.products.margins(filter),
    };
  }

  /** True when the caller may see margins of every branch the query covers. */
  canSeeMargins(auth: AuthContext, branchIds: readonly string[]): boolean {
    return this.scope.holdsAt(auth, 'report.view_cost', branchIds);
  }
}
