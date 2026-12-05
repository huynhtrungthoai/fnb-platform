import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { ControlQueries } from './control-queries.js';
import { ProductQueries } from './product-queries.js';
import { SalesQueries } from './sales-queries.js';

/**
 * Reports (plans/17-reports.md): read-only queries over the tables of orders, payments, cash and
 * inventory by stored business day. The module writes nothing.
 */
@Module({
  imports: [BranchesModule],
  providers: [SalesQueries, ProductQueries, ControlQueries],
})
export class ReportsModule {}
