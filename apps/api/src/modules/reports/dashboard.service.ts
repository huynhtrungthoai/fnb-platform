import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, notInArray, sql } from 'drizzle-orm';

import { addDaysToDate } from '@fnb/contract';
import { getBusinessDate, getBusinessDayRange } from '@fnb/utils';

import { DB } from '../../db/database.js';
import { BranchesService } from '../branches/branches.service.js';
import { cashEntries, cashSessions } from '../cash/schema.js';
import { orders } from '../orders/schema.js';
import { payments } from '../payments/schema.js';
import { hasPermissionAt } from '../rbac/access.js';
import { deviceSyncStates, syncCommands } from '../sync/schema.js';
import { users } from '../users/schema.js';
import { ControlQueries } from './control-queries.js';
import { toInt } from './report-period.js';
import { ReportScopeService } from './report-scope.service.js';
import { addBreakdowns, SalesQueries } from './sales-queries.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database } from '../../db/database.js';
import type {
  BranchComparison,
  BranchComparisonFigures,
  BranchDayState,
  Dashboard,
  DashboardFigures,
  DashboardSession,
  ReportBranch,
  ReportScope,
  SalesBreakdown,
} from '@fnb/contract';

/** A branch with its current business day. */
interface BranchToday {
  branch: ReportBranch;
  today: string;
  timezone: string;
  cutoff: string;
}

const TOP_PRODUCTS = 5;

/** Figures of the dashboard from a breakdown and the voided line count. */
function figuresOf(breakdown: SalesBreakdown, voided: number): DashboardFigures {
  return {
    net: breakdown.net,
    orderCount: breakdown.orderCount,
    averageOrder: breakdown.averageOrder,
    guestCount: breakdown.guestCount,
    voidedAfterKitchen: voided,
  };
}

/**
 * The dashboard (RPT-01 → 04) and the branch comparison of one day (RPT-03, CORE-04), read
 * through the report query layer of M7-01.
 */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly scope: ReportScopeService,
    private readonly sales: SalesQueries,
    private readonly control: ControlQueries,
    private readonly branchesService: BranchesService,
  ) {}

  async dashboard(auth: AuthContext, scope: ReportScope, now = new Date()): Promise<Dashboard> {
    const covered = await this.withToday(
      await this.scope.branches(auth, scope, 'report.sales'),
      now,
    );
    const figures = async (shift: number) => {
      const perBranch = await Promise.all(
        covered.map(async (entry) => {
          const day = addDaysToDate(entry.today, shift);
          const filter = { branchIds: [entry.branch.id], from: day, to: day };
          const [breakdown, voided] = await Promise.all([
            this.sales.breakdown(filter),
            this.sales.voidedAfterKitchenByBranch(filter),
          ]);
          return { breakdown, voided: voided.get(entry.branch.id) ?? 0 };
        }),
      );
      return perBranch;
    };
    const [today, yesterday, lastWeek] = await Promise.all([figures(0), figures(-1), figures(-7)]);
    const total = (list: { breakdown: SalesBreakdown; voided: number }[]) =>
      figuresOf(
        addBreakdowns(list.map((entry) => entry.breakdown)),
        list.reduce((sum, entry) => sum + entry.voided, 0),
      );

    // Branches on the same business day are read together (they nearly always are).
    const byDay = new Map<string, string[]>();
    for (const entry of covered) {
      byDay.set(entry.today, [...(byDay.get(entry.today) ?? []), entry.branch.id]);
    }
    const hourly = new Map<number, number>();
    const top = new Map<
      string,
      { productId: string; name: Dashboard['topProducts'][number]['name']; quantity: number }
    >();
    for (const [day, branchIds] of byDay) {
      const filter = { branchIds, from: day, to: day };
      for (const row of await this.sales.byHour(filter)) {
        hourly.set(row.hour, (hourly.get(row.hour) ?? 0) + row.net);
      }
      for (const row of await this.sales.topProducts(filter, TOP_PRODUCTS)) {
        const entry = top.get(row.productId);
        top.set(row.productId, { ...row, quantity: (entry?.quantity ?? 0) + row.quantity });
      }
    }

    const branchIds = covered.map((entry) => entry.branch.id);
    const [open] =
      branchIds.length > 0
        ? await this.db
            .select({
              openCount: sql<string>`count(*) filter (where ${orders.paymentStatus} in ('unpaid', 'partially_paid'))`,
              kitchenCount: sql<string>`count(*) filter (where ${orders.status} = 'sent')`,
            })
            .from(orders)
            .where(
              and(
                inArray(orders.branchId, branchIds),
                notInArray(orders.status, ['voided', 'completed']),
                // Only recent orders: a forgotten draft of last month is not "open now".
                gte(orders.businessDate, addDaysToDate(covered[0]?.today ?? '', -1)),
              ),
            )
        : [];

    return {
      businessDate: covered[0]?.today ?? getBusinessDate(now),
      generatedAt: now.toISOString(),
      today: total(today),
      yesterday: total(yesterday),
      lastWeek: total(lastWeek),
      hourly: [...hourly.entries()]
        .map(([hour, net]) => ({ hour, net }))
        .sort((a, b) => a.hour - b.hour),
      topProducts: [...top.values()].sort((a, b) => b.quantity - a.quantity).slice(0, TOP_PRODUCTS),
      branches: covered.map((entry, index) => ({
        branch: entry.branch,
        businessDate: entry.today,
        today: figuresOf(today[index]?.breakdown ?? addBreakdowns([]), today[index]?.voided ?? 0),
        lastWeek: figuresOf(
          lastWeek[index]?.breakdown ?? addBreakdowns([]),
          lastWeek[index]?.voided ?? 0,
        ),
      })),
      openOrderCount: toInt(open?.openCount),
      kitchenOrderCount: toInt(open?.kitchenCount),
      sessions: await this.openSessions(auth, covered),
    };
  }

  /**
   * RPT-03: every branch the caller may compare on one business day. Without
   * `report.all_branches` only the working branch is listed.
   */
  async branchComparison(auth: AuthContext, date: string): Promise<BranchComparison> {
    const covered = await this.scope.branches(
      auth,
      this.scope.canSeeAllBranches(auth) ? 'all' : 'branch',
      'report.sales',
    );
    const branchIds = covered.map((branch) => branch.id);
    const filter = { branchIds, from: date, to: date };
    const lastWeekDay = addDaysToDate(date, -7);
    const [byBranch, lastWeek, voided, flagged, money, sessions] = await Promise.all([
      this.sales.breakdownByBranch(filter),
      this.sales.breakdownByBranch({ branchIds, from: lastWeekDay, to: lastWeekDay }),
      this.sales.voidedAfterKitchenByBranch(filter),
      this.control.flaggedOrderCountByBranch(filter),
      this.paymentSplitByBranch(branchIds, date),
      this.sessionStateByBranch(branchIds, date),
    ]);
    const rows = covered.map((branch) => {
      const breakdown = byBranch.get(branch.id) ?? addBreakdowns([]);
      const split = money.get(branch.id) ?? { cash: 0, nonCash: 0 };
      const day = sessions.get(branch.id) ?? { difference: 0, state: 'closed' as BranchDayState };
      return {
        branch,
        figures: {
          net: breakdown.net,
          orderCount: breakdown.orderCount,
          averageOrder: breakdown.averageOrder,
          cash: split.cash,
          nonCash: split.nonCash,
          discount: breakdown.discount,
          voidedAfterKitchen: voided.get(branch.id) ?? 0,
          refund: breakdown.refund,
          cashDifference: day.difference,
        },
        lastWeekNet: lastWeek.get(branch.id)?.net ?? 0,
        state: day.state,
        flaggedOrderCount: flagged.get(branch.id) ?? 0,
      };
    });
    const sum = (key: keyof BranchComparisonFigures) =>
      rows.reduce((total, row) => total + row.figures[key], 0);
    const net = sum('net');
    const orderCount = sum('orderCount');
    return {
      date,
      rows,
      total: {
        net,
        orderCount,
        averageOrder: orderCount > 0 ? Math.round(net / orderCount) : 0,
        cash: sum('cash'),
        nonCash: sum('nonCash'),
        discount: sum('discount'),
        voidedAfterKitchen: sum('voidedAfterKitchen'),
        refund: sum('refund'),
        cashDifference: sum('cashDifference'),
      },
    };
  }

  private async withToday(list: readonly ReportBranch[], now: Date): Promise<BranchToday[]> {
    return Promise.all(
      list.map(async (branch) => {
        const settings = await this.branchesService.getSettings(branch.id, now);
        return {
          branch,
          today: getBusinessDate(now, settings.timezone, settings.dayCutoffTime),
          timezone: settings.timezone,
          cutoff: settings.dayCutoffTime,
        };
      }),
    );
  }

  /** RPT-04: sessions open now, with what they took and the sync state of their device. */
  private async openSessions(
    auth: AuthContext,
    covered: readonly BranchToday[],
  ): Promise<DashboardSession[]> {
    const branchIds = covered.map((entry) => entry.branch.id);
    if (branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        id: cashSessions.id,
        code: cashSessions.code,
        branchId: cashSessions.branchId,
        deviceId: cashSessions.deviceId,
        openedBy: cashSessions.openedBy,
        openedByName: users.fullName,
        openedAt: cashSessions.openedAt,
        openingFloat: cashSessions.openingFloat,
        lastSyncAt: deviceSyncStates.lastPushAt,
      })
      .from(cashSessions)
      .leftJoin(users, eq(users.id, cashSessions.openedBy))
      .leftJoin(deviceSyncStates, eq(deviceSyncStates.deviceId, cashSessions.deviceId))
      .where(and(inArray(cashSessions.branchId, branchIds), eq(cashSessions.status, 'open')))
      .orderBy(asc(cashSessions.openedAt));
    const sessionIds = rows.map((row) => row.id);
    const taken =
      sessionIds.length > 0
        ? await this.db
            .select({
              sessionId: payments.cashSessionId,
              amount: sql<string>`coalesce(sum(${payments.amount}), 0)`,
            })
            .from(payments)
            .where(inArray(payments.cashSessionId, sessionIds))
            .groupBy(payments.cashSessionId)
        : [];
    const drawer =
      sessionIds.length > 0
        ? await this.db
            .select({
              sessionId: cashEntries.cashSessionId,
              amount: sql<string>`coalesce(sum(${cashEntries.amount}), 0)`,
            })
            .from(cashEntries)
            .where(inArray(cashEntries.cashSessionId, sessionIds))
            .groupBy(cashEntries.cashSessionId)
        : [];
    const rejected = await Promise.all(
      rows.map(async (row) => {
        const entry = covered.find((item) => item.branch.id === row.branchId);
        const since = entry
          ? getBusinessDayRange(entry.today, entry.timezone, entry.cutoff).start
          : row.openedAt;
        const [count] = await this.db
          .select({ count: sql<string>`count(*)` })
          .from(syncCommands)
          .where(
            and(
              eq(syncCommands.deviceId, row.deviceId),
              eq(syncCommands.outcome, 'rejected'),
              gte(syncCommands.receivedAt, since),
            ),
          );
        return toInt(count?.count);
      }),
    );
    return rows.map((row, index) => {
      const branch = covered.find((entry) => entry.branch.id === row.branchId)?.branch;
      const canSeeExpected = hasPermissionAt(auth.access, 'cash.view_expected', row.branchId);
      const movement = toInt(drawer.find((entry) => entry.sessionId === row.id)?.amount);
      return {
        id: row.id,
        code: row.code,
        branch: branch ?? { id: row.branchId, code: '', name: '' },
        openedBy: { id: row.openedBy, name: row.openedByName },
        openedAt: row.openedAt.toISOString(),
        amount: toInt(taken.find((entry) => entry.sessionId === row.id)?.amount),
        expectedCash: canSeeExpected ? row.openingFloat + movement : null,
        lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
        rejectedCount: rejected[index] ?? 0,
      };
    });
  }

  /** Money taken on the day in cash and by every other method, by branch. */
  private async paymentSplitByBranch(
    branchIds: readonly string[],
    date: string,
  ): Promise<Map<string, { cash: number; nonCash: number }>> {
    if (branchIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({
        branchId: payments.branchId,
        cash: sql<string>`coalesce(sum(${payments.amount}) filter (where ${payments.method} = 'cash'), 0)`,
        nonCash: sql<string>`coalesce(sum(${payments.amount}) filter (where ${payments.method} <> 'cash'), 0)`,
      })
      .from(payments)
      .where(and(inArray(payments.branchId, [...branchIds]), eq(payments.businessDate, date)))
      .groupBy(payments.branchId);
    return new Map(
      rows.map((row) => [row.branchId, { cash: toInt(row.cash), nonCash: toInt(row.nonCash) }]),
    );
  }

  /** Cash difference of the sessions closed that day and where the branch's day stands. */
  private async sessionStateByBranch(
    branchIds: readonly string[],
    date: string,
  ): Promise<Map<string, { difference: number; state: BranchDayState }>> {
    if (branchIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({
        branchId: cashSessions.branchId,
        difference: sql<string>`coalesce(sum(${cashSessions.difference}), 0)`,
        openCount: sql<string>`count(*) filter (where ${cashSessions.status} = 'open')`,
        syncingCount: sql<string>`count(*) filter (where ${cashSessions.status} = 'syncing')`,
        differenceCount: sql<string>`count(*) filter (where ${cashSessions.difference} <> 0)`,
      })
      .from(cashSessions)
      .where(
        and(inArray(cashSessions.branchId, [...branchIds]), eq(cashSessions.businessDate, date)),
      )
      .groupBy(cashSessions.branchId);
    return new Map(
      rows.map((row) => {
        const state: BranchDayState =
          toInt(row.openCount) > 0
            ? 'open'
            : toInt(row.syncingCount) > 0
              ? 'syncing'
              : toInt(row.differenceCount) > 0
                ? 'difference'
                : 'closed';
        return [row.branchId, { difference: toInt(row.difference), state }];
      }),
    );
  }
}
