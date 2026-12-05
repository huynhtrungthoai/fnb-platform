import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, lte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import {
  provisionalCodeOf,
  requireDevice,
  violation,
} from '../../common/commands/command-context.js';
import { AppError, notFound } from '../../common/errors/app-error.js';
import { Paginated, toLimitOffset } from '../../common/http/pagination.js';
import { DB } from '../../db/database.js';
import { PermissionGate } from '../approvals/permission-gate.js';
import { AuditService } from '../audit/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { DocumentNumbersService } from '../branches/document-numbers.service.js';
import { devices } from '../devices/schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { hasPermissionAt } from '../rbac/access.js';
import { RbacService } from '../rbac/rbac.service.js';
import { users } from '../users/schema.js';
import { CashLedgerService } from './cash-ledger.service.js';
import { CashReportRepository } from './cash-report.repository.js';
import { cashAccounts, cashEntries, cashSessionCounts, cashSessions } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { CashSessionRow } from './cash-ledger.service.js';
import type {
  ApproveCashSession,
  AuditAction,
  CarryOverResult,
  CashMovement,
  CashSession,
  CashSessionListItem,
  CashSessionListQuery,
  CashSessionReport,
  CloseCashSession,
  OpenCashSession,
} from '@fnb/contract';

/**
 * A difference between counted and expected cash above this needs a note (CASH-06). The
 * threshold is still an open question (14); until it is set, any difference needs one.
 */
export const CASH_DIFFERENCE_NOTE_THRESHOLD = 0;

const iso = (value: Date | null): string | null => value?.toISOString() ?? null;

/** A session row in the response shape; the expected cash only when the caller may see it. */
export function toCashSession(row: CashSessionRow, canSeeExpected: boolean): CashSession {
  return {
    id: row.id,
    code: row.code,
    provisionalCode: row.provisionalCode,
    branchId: row.branchId,
    deviceId: row.deviceId,
    cashAccountId: row.cashAccountId,
    status: row.status,
    businessDate: row.businessDate,
    openedBy: row.openedBy,
    openedAt: row.openedAt.toISOString(),
    openingFloat: row.openingFloat,
    closedBy: row.closedBy,
    closedAt: iso(row.closedAt),
    countedAmount: row.countedAmount,
    expectedAmount: canSeeExpected ? row.expectedAmount : null,
    difference: canSeeExpected ? row.difference : null,
    closeNote: row.closeNote,
    lastSeq: row.lastSeq,
    approvedBy: row.approvedBy,
    approvedAt: iso(row.approvedAt),
    approvalNote: row.approvalNote,
    isOffline: row.isOffline,
  };
}

/**
 * Cashier sessions (CASH-01 → 10, 14 "Ca, két và thiết bị"): one open session per cashier
 * device, tied to the device's drawer fund. Movements of the drawer go to the cash book through
 * `CashLedgerService`. Every action also runs for an offline command (CASH-10).
 */
@Injectable()
export class CashSessionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: CashLedgerService,
    private readonly reports: CashReportRepository,
    private readonly orders: OrdersService,
    private readonly branches: BranchesService,
    private readonly numbers: DocumentNumbersService,
    private readonly rbac: RbacService,
    private readonly gate: PermissionGate,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** CASH-01, 02: opens the session of this device; unpaid orders carried over join it. */
  async open(context: CommandContext, input: OpenCashSession): Promise<CashSessionReport> {
    const deviceId = requireDevice(context);
    const existing = await this.ledger.findSession(input.id);
    if (existing) {
      if (existing.deviceId !== deviceId) {
        throw new AppError('CONFLICT', 'Another session already has this id');
      }
      context.documentCode = existing.code;
      return this.report(context, existing);
    }
    const device = await this.device(deviceId);
    if (device.kind !== 'pos') {
      // 14: handhelds and kitchen screens have no drawer; their orders are paid at a cashier.
      throw new AppError('DEVICE_HAS_NO_DRAWER', `${device.code} has no cash drawer`);
    }
    const open = await this.ledger.findOpenSession(deviceId);
    if (open) {
      violation(
        context,
        new AppError('CASH_SESSION_ALREADY_OPEN', 'This device already has an open session', {
          params: { sessionId: open.id },
        }),
      );
      // Offline: the device closed it in a command still to come; the server closes it now.
      await this.db
        .update(cashSessions)
        .set({ status: 'pending_approval', closedAt: context.occurredAt })
        .where(eq(cashSessions.id, open.id));
    }
    const settings = await this.branches.getSettings(context.branchId);
    await this.db.transaction(async (tx) => {
      const accountId = await this.drawerOf(tx, context.branchId, deviceId, device.code);
      const { code } = await this.numbers.next(tx, context.branchId, 'cash_session');
      context.documentCode = code;
      await tx.insert(cashSessions).values({
        id: input.id,
        code,
        provisionalCode: provisionalCodeOf(context, 'cash_session'),
        branchId: context.branchId,
        deviceId,
        cashAccountId: accountId,
        status: 'open',
        businessDate: this.orders.businessDate(settings, context.occurredAt),
        openedBy: context.actorUserId,
        openedAt: context.occurredAt,
        openingFloat: input.openingFloat,
        isOffline: context.mode === 'offline',
      });
      await this.orders.adoptCarriedOrders(tx, context, deviceId, input.id);
      await this.record(tx, context, 'cash_session.open', input.id, {
        after: { code, openingFloat: input.openingFloat },
      });
    });
    return this.report(context, await this.requireSession(context, input.id));
  }

  /** CASH-03: the open session of the calling device with what it took so far, or null. */
  async current(context: CommandContext): Promise<CashSessionReport | null> {
    const session = await this.ledger.findOpenSession(requireDevice(context));
    return session ? this.report(context, session) : null;
  }

  /**
   * CASH-04: cash put in or taken out of the drawer. A pay-out above the group's
   * `max_pay_out_amount` needs an approval (06 section 5).
   */
  async move(
    context: CommandContext,
    sessionId: string,
    input: CashMovement,
  ): Promise<CashSessionReport> {
    const [existing] = await this.db.select().from(cashEntries).where(eq(cashEntries.id, input.id));
    if (existing) {
      context.documentCode = (await this.ledger.voucherCode(existing.voucherId)) ?? undefined;
    } else {
      await this.db.transaction(async (tx) => {
        const session = await this.requireOwnOpen(tx, context, sessionId);
        const gate = await this.gate.authorize(
          context,
          'cash.pay_in_out',
          input.kind === 'pay_out' ? { key: 'maxPayOutAmount', value: input.amount } : undefined,
        );
        const settings = await this.branches.getSettings(context.branchId);
        const late = session.status === 'approved';
        // The movement's id is its voucher id, so the code reads back from either.
        context.documentCode = await this.ledger.codeVoucher(tx, {
          id: input.id,
          branchId: context.branchId,
          kind: input.kind,
          provisionalCode: provisionalCodeOf(context, input.kind),
        });
        await this.ledger.post(tx, {
          id: input.id,
          voucherId: input.id,
          branchId: context.branchId,
          cashAccountId: session.cashAccountId,
          cashSessionId: late ? null : session.id,
          kind: late ? 'adjustment' : input.kind,
          systemCategory: input.kind,
          amount: input.kind === 'pay_in' ? input.amount : -input.amount,
          note: input.reason,
          isOffline: context.mode === 'offline',
          businessDate: this.orders.businessDate(settings, context.occurredAt),
          occurredAt: context.occurredAt,
          createdBy: context.actorUserId,
        });
        await this.record(tx, context, `cash_session.${input.kind}`, session.id, {
          after: {
            movementId: input.id,
            code: context.documentCode,
            amount: input.amount,
            reason: input.reason,
          },
          approverUserId: gate.approverUserId,
          approvalReason: gate.reason,
        });
      });
    }
    return this.report(context, await this.requireSession(context, sessionId));
  }

  /**
   * CASH-08: takes the unpaid orders off the session so it can close; they join the next session
   * opened on the device.
   */
  async carryOver(context: CommandContext, sessionId: string): Promise<CarryOverResult> {
    return this.db.transaction(async (tx) => {
      const session = await this.requireOwnOpen(tx, context, sessionId);
      const orderIds = await this.reports.unpaidOrderIds(session.id, tx);
      await this.orders.carryOver(tx, context, session.id, orderIds);
      if (orderIds.length > 0) {
        await this.record(tx, context, 'cash_session.carry_over', session.id, {
          after: { orderIds },
        });
      }
      return { orderIds };
    });
  }

  /**
   * CASH-05 → 08: counts the drawer and closes the session. Refused while unpaid orders remain
   * on it (carry them over first). The session waits in `syncing` until every command of the
   * device up to `lastSeq` has arrived; then it waits for approval (14).
   */
  async close(
    context: CommandContext,
    sessionId: string,
    input: CloseCashSession,
  ): Promise<CashSessionReport> {
    await this.db.transaction(async (tx) => {
      const session = await this.requireOwnOpen(tx, context, sessionId);
      if (session.status !== 'open') {
        violation(context, new AppError('CASH_SESSION_NOT_OPEN', `Session is ${session.status}`));
        return;
      }
      const unpaid = await this.reports.unpaidOrderIds(session.id, tx);
      if (unpaid.length > 0) {
        violation(
          context,
          new AppError('CASH_SESSION_HAS_UNPAID_ORDERS', 'Unpaid orders remain', {
            params: { count: unpaid.length },
          }),
        );
      }
      const figures = await this.reports.figures(session.id, tx);
      const expected = session.openingFloat + figures.drawerMovement;
      const counted =
        input.counts === null
          ? (input.countedAmount ?? 0)
          : input.counts.reduce((total, row) => total + row.denomination * row.quantity, 0);
      const difference = counted - expected;
      if (Math.abs(difference) > CASH_DIFFERENCE_NOTE_THRESHOLD && input.note === null) {
        violation(
          context,
          new AppError('CASH_DIFFERENCE_NOTE_REQUIRED', 'Explain the difference', {
            params: { difference },
          }),
        );
      }
      const received = await this.reports.contiguousSeq(session.deviceId, tx);
      const isComplete = input.lastSeq === null || received >= input.lastSeq;
      await tx
        .update(cashSessions)
        .set({
          status: isComplete ? 'pending_approval' : 'syncing',
          closedBy: context.actorUserId,
          closedAt: context.occurredAt,
          countedAmount: counted,
          expectedAmount: expected,
          difference,
          closeNote: input.note,
          lastSeq: input.lastSeq,
        })
        .where(eq(cashSessions.id, session.id));
      if (input.counts && input.counts.length > 0) {
        await tx.insert(cashSessionCounts).values(
          input.counts.map((row) => ({
            branchId: session.branchId,
            cashSessionId: session.id,
            denomination: row.denomination,
            quantity: row.quantity,
          })),
        );
      }
      await this.record(tx, context, 'cash_session.close', session.id, {
        after: { counted, expected, difference, note: input.note, lastSeq: input.lastSeq },
      });
    });
    const closed = await this.requireSession(context, sessionId);
    await this.alertDifference(closed);
    return this.report(context, closed);
  }

  /**
   * Operational alert (04 "Thông báo", M7-07): a session closed with counted cash different from
   * the expected cash, beyond the threshold that needs a note, goes to the branch's Discord.
   */
  private async alertDifference(session: CashSessionRow): Promise<void> {
    const difference = session.difference ?? 0;
    if (session.closedAt === null || Math.abs(difference) <= CASH_DIFFERENCE_NOTE_THRESHOLD) {
      return;
    }
    try {
      const [branch, [opener]] = await Promise.all([
        this.branches.getById(session.branchId),
        this.db.select({ name: users.fullName }).from(users).where(eq(users.id, session.openedBy)),
      ]);
      await this.notifications.notify({
        kind: 'cash_difference',
        branchId: session.branchId,
        dedupeKey: `cash-difference:${session.id}`,
        params: {
          branch: { code: branch.code, name: branch.name },
          sessionCode: session.code,
          cashier: opener?.name ?? '',
          businessDate: session.businessDate,
          expected: session.expectedAmount ?? 0,
          counted: session.countedAmount ?? 0,
          difference,
          note: session.closeNote,
        },
      });
    } catch {
      // The alert is a convenience: the session list and the report show the difference anyway.
    }
  }

  /** CASH-09: a manager approves a closed session; it is locked from then on. */
  async approve(
    context: CommandContext,
    sessionId: string,
    input: ApproveCashSession,
  ): Promise<CashSessionReport> {
    await this.db.transaction(async (tx) => {
      const session = await this.requireSession(context, sessionId, tx, true);
      if (session.status !== 'pending_approval') {
        throw new AppError('CASH_SESSION_NOT_APPROVABLE', `Session is ${session.status}`, {
          params: { status: session.status },
        });
      }
      // D-66: refunds to check need the manager's note; approving stays allowed.
      const flagged = await this.reports.flaggedRefunds(session.id, tx);
      if (flagged.length > 0 && !input.note) {
        throw new AppError(
          'CASH_FLAGGED_REFUNDS_NOTE_REQUIRED',
          'Acknowledge the refunds to check',
          {
            params: { codes: flagged.map((refund) => refund.code) },
          },
        );
      }
      await tx
        .update(cashSessions)
        .set({
          status: 'approved',
          approvedBy: context.actorUserId,
          approvedAt: context.occurredAt,
          approvalNote: input.note,
        })
        .where(eq(cashSessions.id, session.id));
      await this.record(tx, context, 'cash_session.approve', session.id, {
        before: { difference: session.difference },
        after: {
          note: input.note,
          ...(flagged.length > 0
            ? { flaggedRefunds: flagged.map((refund) => ({ id: refund.id, code: refund.code })) }
            : {}),
        },
      });
    });
    return this.report(context, await this.requireSession(context, sessionId));
  }

  /** CASH-09: sessions of the branch, newest first. */
  async list(
    context: CommandContext,
    query: CashSessionListQuery,
  ): Promise<Paginated<CashSessionListItem>> {
    const conditions = [eq(cashSessions.branchId, context.branchId)];
    if (query.status) conditions.push(eq(cashSessions.status, query.status));
    if (query.businessDate) conditions.push(eq(cashSessions.businessDate, query.businessDate));
    if (query.deviceId) conditions.push(eq(cashSessions.deviceId, query.deviceId));
    const { limit, offset } = toLimitOffset(query);
    const where = and(...conditions);
    const openers = alias(users, 'openers');
    const closers = alias(users, 'closers');
    const approvers = alias(users, 'approvers');
    const [rows, totals] = await Promise.all([
      this.db
        .select({
          session: cashSessions,
          deviceCode: devices.code,
          openedByName: openers.fullName,
          closedByName: closers.fullName,
          approvedByName: approvers.fullName,
        })
        .from(cashSessions)
        .leftJoin(devices, eq(devices.id, cashSessions.deviceId))
        .leftJoin(openers, eq(openers.id, cashSessions.openedBy))
        .leftJoin(closers, eq(closers.id, cashSessions.closedBy))
        .leftJoin(approvers, eq(approvers.id, cashSessions.approvedBy))
        .where(where)
        .orderBy(desc(cashSessions.openedAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(cashSessions).where(where),
    ]);
    const canSee = this.canSeeExpected(context);
    const ids = rows.map((row) => row.session.id);
    const [revenue, flagged] = await Promise.all([
      this.reports.revenueBySession(ids),
      this.reports.flaggedRefundCounts(ids),
    ]);
    return new Paginated(
      rows.map((row) => ({
        ...toCashSession(row.session, canSee),
        deviceCode: row.deviceCode,
        openedByName: row.openedByName,
        closedByName: row.closedByName,
        approvedByName: row.approvedByName,
        revenue: revenue.get(row.session.id) ?? 0,
        flaggedRefundCount: flagged.get(row.session.id) ?? 0,
      })),
      totals[0]?.total ?? 0,
      query,
    );
  }

  /** CASH-07: the report of one session of the branch. */
  async get(context: CommandContext, sessionId: string): Promise<CashSessionReport> {
    return this.report(context, await this.requireSession(context, sessionId));
  }

  /**
   * Sessions of a device waiting in `syncing` whose last command has now arrived move on to
   * approval (14). Called by sync after each push.
   */
  async promoteSynced(tx: Executor, deviceId: string, contiguousSeq: number): Promise<void> {
    await tx
      .update(cashSessions)
      .set({ status: 'pending_approval' })
      .where(
        and(
          eq(cashSessions.deviceId, deviceId),
          eq(cashSessions.status, 'syncing'),
          lte(cashSessions.lastSeq, contiguousSeq),
        ),
      );
  }

  private canSeeExpected(context: CommandContext): boolean {
    return context.auth
      ? hasPermissionAt(context.auth.access, 'cash.view_expected', context.branchId)
      : false;
  }

  private async report(
    context: CommandContext,
    session: CashSessionRow,
  ): Promise<CashSessionReport> {
    const canSee = this.canSeeExpected(context);
    const [figures, flaggedRefunds] = await Promise.all([
      this.reports.figures(session.id),
      this.reports.flaggedRefunds(session.id),
    ]);
    return {
      session: toCashSession(session, canSee),
      orderCount: figures.orderCount,
      revenue: figures.revenue,
      byMethod: figures.byMethod,
      tips: figures.tips,
      discounts: figures.discounts,
      voidedOrders: figures.voidedOrders,
      cashRefunds: figures.cashRefunds,
      payIn: figures.payIn,
      payOut: figures.payOut,
      unpaidOrders: figures.unpaidOrders,
      expectedCash: canSee ? session.openingFloat + figures.drawerMovement : null,
      counts: figures.counts,
      flaggedRefunds,
    };
  }

  private async device(deviceId: string): Promise<{ kind: string; code: string }> {
    const [row] = await this.db
      .select({ kind: devices.kind, code: devices.code })
      .from(devices)
      .where(eq(devices.id, deviceId));
    if (!row) {
      throw notFound('device', deviceId);
    }
    return row;
  }

  /** The drawer fund of the device, created with its first session (14). */
  private async drawerOf(
    tx: Executor,
    branchId: string,
    deviceId: string,
    code: string,
  ): Promise<string> {
    await tx
      .insert(cashAccounts)
      .values({ branchId, kind: 'drawer', name: `Két ${code}`, deviceId })
      .onConflictDoNothing({ target: cashAccounts.deviceId });
    const [row] = await tx
      .select({ id: cashAccounts.id })
      .from(cashAccounts)
      .where(eq(cashAccounts.deviceId, deviceId));
    return row?.id ?? '';
  }

  private async requireSession(
    context: CommandContext,
    sessionId: string,
    executor: Executor = this.db,
    forUpdate = false,
  ): Promise<CashSessionRow> {
    const session = await this.ledger.findSession(sessionId, executor, forUpdate);
    if (session?.branchId !== context.branchId) {
      throw notFound('cash_session', sessionId);
    }
    return session;
  }

  /**
   * A session of the calling device, locked. Online it must be open; offline a command may come
   * after the session was closed or approved, and is then booked outside it (14).
   */
  private async requireOwnOpen(
    tx: Executor,
    context: CommandContext,
    sessionId: string,
  ): Promise<CashSessionRow> {
    const deviceId = requireDevice(context);
    const session = await this.requireSession(context, sessionId, tx, true);
    if (session.deviceId !== deviceId) {
      throw notFound('cash_session', sessionId);
    }
    if (session.status !== 'open') {
      violation(
        context,
        new AppError(
          session.status === 'approved' ? 'CASH_SESSION_APPROVED' : 'CASH_SESSION_NOT_OPEN',
          `Session is ${session.status}`,
        ),
      );
    }
    return session;
  }

  private async record(
    tx: Executor,
    context: CommandContext,
    action: AuditAction,
    sessionId: string,
    details: {
      before?: Record<string, unknown>;
      after: Record<string, unknown>;
      approverUserId?: string | null;
      approvalReason?: string | null;
    },
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        actorUserId: context.actorUserId,
        branchId: context.branchId,
        deviceId: context.deviceId,
        entityType: 'cash_session',
        entityId: sessionId,
        ...(details.before ? { before: details.before } : {}),
        after: details.after,
        metadata: {
          isOffline: context.mode === 'offline',
          ...(details.approverUserId
            ? {
                approval: {
                  approverUserId: details.approverUserId,
                  reason: details.approvalReason ?? null,
                },
              }
            : {}),
        },
      },
      tx,
    );
  }
}
