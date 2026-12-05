import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, count, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

import { PAYMENT_METHODS } from '@fnb/contract';
import { getBusinessDate, getBusinessDayRange } from '@fnb/utils';

import { DB } from '../../db/database.js';
import { QueueService } from '../../queue/queue.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { cashSessions } from '../cash/schema.js';
import { StockService } from '../inventory/stock.service.js';
import { LOW_STOCK_LISTED } from '../notifications/notification-messages.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ControlQueries } from './control-queries.js';
import { SalesQueries } from './sales-queries.js';

import type { Database } from '../../db/database.js';
import type { NotificationParams } from '../notifications/notification-messages.js';
import type { NotifyOutcome } from '../notifications/notifications.service.js';
import type { OnModuleInit } from '@nestjs/common';

/** Queue of the scheduled report jobs (RPT-52). */
export const REPORTS_QUEUE = 'reports';
/** Job looking for branches whose business day has just closed. */
export const DAILY_REPORT_SWEEP_JOB = 'daily-report-sweep';
/** How often the sweep looks: the report leaves at most this long after the cutoff. */
export const DAILY_REPORT_SWEEP_EVERY_MS = 5 * 60 * 1000;
/** A day closed longer ago than this is not reported any more (first start, long outage). */
const MAX_REPORT_DELAY_MS = 12 * 3600 * 1000;

const jobSchema = z.object({});

const DAY_MS = 86_400_000;

/** The business day before an ISO date. */
function previousIsoDate(isoDate: string): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
}

/** Key of the end-of-day report of a branch and day: sent once (`notifications.dedupe_key`). */
export const dailyReportKey = (branchId: string, businessDate: string): string =>
  `daily-report:${branchId}:${businessDate}`;

/**
 * RPT-52, M7-07: the end-of-day report of each branch, posted to its Discord channel once its
 * business day closes (the branch's cutoff, `day_cutoff_time`). A scheduled job looks every five
 * minutes; the message is stored once per branch and day, then sent with retries by the
 * `notifications` module. Figures come from the same queries as the report screens.
 */
@Injectable()
export class DailyReportService implements OnModuleInit {
  private readonly logger = new Logger('DailyReport');

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly queues: QueueService,
    private readonly branches: BranchesService,
    private readonly sales: SalesQueries,
    private readonly control: ControlQueries,
    private readonly stock: StockService,
    private readonly notifications: NotificationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.queues.register(REPORTS_QUEUE, jobSchema, async () => this.sweep());
    try {
      await this.queues.schedule(
        REPORTS_QUEUE,
        DAILY_REPORT_SWEEP_JOB,
        DAILY_REPORT_SWEEP_EVERY_MS,
        { name: DAILY_REPORT_SWEEP_JOB, data: {} },
      );
    } catch (error) {
      this.logger.error(`Could not schedule the end-of-day report: ${String(error)}`);
    }
  }

  /** Queues the report of every active branch whose last business day closed recently. */
  async sweep(now: Date = new Date()): Promise<number> {
    let queued = 0;
    for (const branch of await this.branches.allSummaries()) {
      if (!branch.isActive) {
        continue;
      }
      const settings = await this.branches.getSettings(branch.id, now);
      const today = getBusinessDate(now, settings.timezone, settings.dayCutoffTime);
      const closed = previousIsoDate(today);
      const { end } = getBusinessDayRange(closed, settings.timezone, settings.dayCutoffTime);
      if (now.getTime() - end.getTime() > MAX_REPORT_DELAY_MS) {
        continue;
      }
      if ((await this.send(branch.id, closed)) === 'queued') {
        queued += 1;
      }
    }
    return queued;
  }

  /** Builds and queues the report of a branch and day; once per branch and day. */
  async send(branchId: string, businessDate: string): Promise<NotifyOutcome> {
    if (!(await this.notifications.isConfigured(branchId))) {
      return 'not_configured';
    }
    if (await this.notifications.exists(dailyReportKey(branchId, businessDate))) {
      return 'duplicate';
    }
    return this.notifications.notify({
      kind: 'daily_report',
      branchId,
      dedupeKey: dailyReportKey(branchId, businessDate),
      params: await this.build(branchId, businessDate),
    });
  }

  /** Figures of the report (RPT-52): revenue, orders, methods, voids, refunds, cash, stock. */
  async build(branchId: string, businessDate: string): Promise<NotificationParams<'daily_report'>> {
    const branch = await this.branches.getById(branchId);
    const filter = { branchIds: [branchId], from: businessDate, to: businessDate };
    const [breakdown, taken, given, voids, differences, flagged, lowStock, open] =
      await Promise.all([
        this.sales.breakdown(filter),
        this.sales.paymentsByMethod(filter),
        this.sales.refundsByMethod(filter),
        this.control.voids(filter),
        this.control.cashDifferences(filter),
        this.control.flagged(filter),
        this.stock.lowStock(branchId),
        this.db
          .select({ total: count() })
          .from(cashSessions)
          .where(
            and(
              eq(cashSessions.branchId, branchId),
              eq(cashSessions.businessDate, businessDate),
              inArray(cashSessions.status, ['open', 'syncing', 'pending_approval']),
            ),
          ),
      ]);
    return {
      branch: { code: branch.code, name: branch.name },
      businessDate,
      orderCount: breakdown.orderCount,
      averageOrder: breakdown.averageOrder,
      gross: breakdown.gross,
      discount: breakdown.discount,
      refund: breakdown.refund,
      net: breakdown.net,
      payments: PAYMENT_METHODS.map((method) => ({
        method,
        amount: taken.find((row) => row.key === method)?.amount ?? 0,
        refund: given.find((row) => row.key === method)?.amount ?? 0,
      })).filter((row) => row.amount > 0 || row.refund > 0),
      voided: voids.reduce((sum, row) => sum + row.amount, 0),
      voidedAfterKitchen: voids
        .filter((row) => row.isAfterKitchen)
        .reduce((sum, row) => sum + row.amount, 0),
      sessions: differences
        .filter((row) => row.difference !== 0)
        .map((row) => ({
          code: row.code,
          cashier: row.openedBy.name ?? '',
          difference: row.difference,
        })),
      cashDifference: differences.reduce((sum, row) => sum + row.difference, 0),
      openSessionCount: open[0]?.total ?? 0,
      flaggedCount: flagged.length,
      lowStock: lowStock.slice(0, LOW_STOCK_LISTED),
      lowStockCount: lowStock.length,
    };
  }
}
