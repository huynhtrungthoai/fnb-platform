import { Injectable } from '@nestjs/common';

import { PAYMENT_METHODS, previousPeriod, reportDayCount } from '@fnb/contract';

import { assertReportPeriod, average } from './report-period.js';
import { ReportScopeService } from './report-scope.service.js';
import { SalesQueries } from './sales-queries.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { ReportFilter } from './report-period.js';
import type { PermissionCode, ReportBranch, SalesReport, SalesReportQuery } from '@fnb/contract';

/** Business days of each ISO weekday (1 Monday … 7 Sunday) from `from` to `to`. */
export function weekdayCounts(from: string, to: string): Map<number, number> {
  const counts = new Map<number, number>();
  const days = reportDayCount(from, to);
  const start = Date.parse(`${from}T00:00:00Z`);
  for (let index = 0; index < days; index += 1) {
    const day = new Date(start + index * 86_400_000).getUTCDay();
    const weekday = day === 0 ? 7 : day;
    counts.set(weekday, (counts.get(weekday) ?? 0) + 1);
  }
  return counts;
}

/** The revenue report (RPT-10 → 15, M7-03). */
@Injectable()
export class SalesReportService {
  constructor(
    private readonly scope: ReportScopeService,
    private readonly sales: SalesQueries,
  ) {}

  /** Branches and filter of a report period; shared by the sales and export endpoints. */
  async filterOf(
    auth: AuthContext,
    query: Pick<SalesReportQuery, 'from' | 'to' | 'scope' | 'orderType'>,
    permission: PermissionCode,
  ): Promise<{ branches: ReportBranch[]; filter: ReportFilter }> {
    assertReportPeriod(query.from, query.to);
    const branches = await this.scope.branches(auth, query.scope, permission);
    return {
      branches,
      filter: {
        branchIds: branches.map((branch) => branch.id),
        from: query.from,
        to: query.to,
        orderType: query.orderType,
      },
    };
  }

  async report(auth: AuthContext, query: SalesReportQuery): Promise<SalesReport> {
    const { branches, filter } = await this.filterOf(auth, query, 'report.sales');
    const before = previousPeriod(query.from, query.to);
    const [
      summary,
      previous,
      series,
      byBranch,
      byOrderType,
      taken,
      given,
      sessions,
      sessionRefunds,
      cashiers,
      hours,
      weekdays,
    ] = await Promise.all([
      this.sales.breakdown(filter),
      query.compare === true
        ? this.sales.breakdown({ ...filter, ...before })
        : Promise.resolve(null),
      this.sales.series(filter, query.groupBy),
      this.sales.breakdownByBranch(filter),
      this.sales.byOrderType(filter),
      this.sales.paymentsByMethod(filter),
      this.sales.refundsByMethod(filter),
      this.sales.paymentsBySession(filter),
      this.sales.refundsBySession(filter),
      this.sales.byCashier(filter),
      this.sales.byHour(filter),
      this.sales.byWeekday(filter),
    ]);
    const days = reportDayCount(query.from, query.to);
    const weekdayDays = weekdayCounts(query.from, query.to);
    const branchOf = (id: string): ReportBranch =>
      branches.find((branch) => branch.id === id) ?? { id, code: '', name: '' };
    return {
      from: query.from,
      to: query.to,
      branches,
      summary,
      previous,
      series,
      byBranch: branches.map((branch) => {
        const entry = byBranch.get(branch.id);
        return {
          branch,
          net: entry?.net ?? 0,
          orderCount: entry?.orderCount ?? 0,
          averageOrder: entry?.averageOrder ?? 0,
        };
      }),
      byOrderType,
      byPaymentMethod: PAYMENT_METHODS.map((method) => {
        const amount = taken.find((row) => row.key === method);
        const refund = given.find((row) => row.key === method);
        return {
          method,
          amount: amount?.amount ?? 0,
          paymentCount: amount?.count ?? 0,
          refund: refund?.amount ?? 0,
          net: (amount?.amount ?? 0) - (refund?.amount ?? 0),
        };
      }).filter((row) => row.paymentCount > 0 || row.refund > 0),
      bySession: sessions.map((row) => ({
        sessionId: row.sessionId,
        code: row.code,
        branch: branchOf(row.branchId),
        openedBy: { id: row.openedBy, name: row.openedByName },
        openedAt: row.openedAt.toISOString(),
        closedAt: row.closedAt?.toISOString() ?? null,
        businessDate: row.businessDate,
        amount: row.amount,
        paymentCount: row.paymentCount,
        refund: sessionRefunds.find((entry) => entry.key === row.sessionId)?.amount ?? 0,
      })),
      byCashier: cashiers.map((row) => ({
        cashier: { id: row.userId, name: row.name },
        amount: row.amount,
        paymentCount: row.count,
        refund: row.refund,
      })),
      byHour: hours.map((row) => ({ ...row, averageNet: average(row.net, days) })),
      byWeekday: [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
        const row = weekdays.find((entry) => entry.weekday === weekday);
        const dayCount = weekdayDays.get(weekday) ?? 0;
        return {
          weekday,
          net: row?.net ?? 0,
          orderCount: row?.orderCount ?? 0,
          dayCount,
          averageNet: average(row?.net ?? 0, dayCount),
        };
      }),
    };
  }
}
