import { Injectable } from '@nestjs/common';

import { ControlQueries } from './control-queries.js';
import { SalesReportService } from './sales-report.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ControlReport, ReportBranch, ReportPeriodQuery } from '@fnb/contract';

/** The control report (RPT-30 → 34, M7-05). */
@Injectable()
export class ControlReportService {
  constructor(
    private readonly periods: SalesReportService,
    private readonly control: ControlQueries,
  ) {}

  async report(auth: AuthContext, query: ReportPeriodQuery): Promise<ControlReport> {
    const { branches, filter } = await this.periods.filterOf(auth, query, 'report.control');
    const [discounts, voids, refunds, cashDifferences, flagged] = await Promise.all([
      this.control.discounts(filter),
      this.control.voids(filter),
      this.control.refunds(filter),
      this.control.cashDifferences(filter),
      this.control.flagged(filter),
    ]);
    const branchOf = (id: string): ReportBranch =>
      branches.find((branch) => branch.id === id) ?? { id, code: '', name: '' };
    const iso = (value: Date) => value.toISOString();
    const sum = (list: readonly { amount: number }[]) =>
      list.reduce((total, row) => total + row.amount, 0);
    return {
      from: query.from,
      to: query.to,
      branches,
      totals: {
        discount: sum(discounts),
        voided: sum(voids),
        voidedAfterKitchen: sum(voids.filter((row) => row.isAfterKitchen)),
        refund: sum(refunds),
        cashDifference: cashDifferences.reduce((total, row) => total + row.difference, 0),
        cashShortage: cashDifferences.reduce(
          (total, row) => total + Math.min(row.difference, 0),
          0,
        ),
        flaggedCount: flagged.length,
      },
      discounts: discounts.map(({ branchId, occurredAt, ...row }) => ({
        ...row,
        branch: branchOf(branchId),
        occurredAt: iso(occurredAt),
      })),
      voids: voids.map(({ branchId, occurredAt, ...row }) => ({
        ...row,
        branch: branchOf(branchId),
        occurredAt: iso(occurredAt),
      })),
      refunds: refunds.map(({ branchId, occurredAt, ...row }) => ({
        ...row,
        branch: branchOf(branchId),
        occurredAt: iso(occurredAt),
      })),
      cashDifferences: cashDifferences.map(({ branchId, closedAt, ...row }) => ({
        ...row,
        branch: branchOf(branchId),
        closedAt: closedAt?.toISOString() ?? null,
      })),
      flagged: flagged.map(({ branchId, occurredAt, ...row }) => ({
        ...row,
        branch: branchOf(branchId),
        occurredAt: iso(occurredAt),
      })),
    };
  }
}
