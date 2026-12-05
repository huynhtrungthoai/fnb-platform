import { Controller, Get } from '@nestjs/common';

import {
  branchComparisonQuerySchema,
  branchComparisonSchema,
  dashboardSchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { DashboardService } from './dashboard.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { BranchComparison, BranchComparisonQuery, Dashboard } from '@fnb/contract';

/** Today at a glance and the comparison of branches (RPT-01 → 04, CORE-04, M7-02). */
@Controller('reports')
export class DashboardController {
  constructor(private readonly dashboards: DashboardService) {}

  @RequirePermission('report.sales')
  @ZResponse(dashboardSchema, {
    summary: 'Today of the working branch: key figures, hours, best sellers, open sessions',
  })
  @Get('dashboard')
  dashboard(@Auth() auth: AuthContext): Promise<Dashboard> {
    return this.dashboards.dashboard(auth, 'branch');
  }

  /** CORE-04: the same dashboard over every branch the caller reaches with `report.sales`. */
  @RequirePermission('report.all_branches')
  @ZResponse(dashboardSchema, {
    summary: 'Today of every branch combined, with one row per branch (RPT-01 → 04, CORE-04)',
  })
  @Get('dashboard/all-branches')
  allBranches(@Auth() auth: AuthContext): Promise<Dashboard> {
    return this.dashboards.dashboard(auth, 'all');
  }

  @RequirePermission('report.sales')
  @ZResponse(branchComparisonSchema, {
    summary: 'Figures of every branch the caller may compare on one business day (RPT-03)',
  })
  @Get('branches')
  branches(
    @Auth() auth: AuthContext,
    @ZQuery(branchComparisonQuerySchema) query: BranchComparisonQuery,
  ): Promise<BranchComparison> {
    return this.dashboards.branchComparison(auth, query.date);
  }
}
