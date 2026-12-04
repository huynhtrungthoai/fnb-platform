import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, inArray, sql, sum } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import { orders } from '../orders/schema.js';
import { payments, refunds } from '../payments/schema.js';
import { deviceSyncStates } from '../sync/schema.js';
import { cashEntries, cashSessionCounts, cashVouchers } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { FlaggedRefund, PaymentMethod } from '@fnb/contract';

/** Figures of one session, read from the sales tables (read only: other modules own them). */
export interface SessionFigures {
  orderCount: number;
  revenue: number;
  byMethod: { method: PaymentMethod; amount: number }[];
  tips: number;
  discounts: number;
  voidedOrders: number;
  cashRefunds: number;
  payIn: number;
  payOut: number;
  unpaidOrders: number;
  /** Sum of the session's cash book lines: what the drawer moved by since it opened. */
  drawerMovement: number;
  counts: { denomination: number; quantity: number }[];
}

const toNumber = (value: unknown): number => Number(value ?? 0);

/** A refund recorded with at least one flag to check (D-66). */
const FLAGGED = sql`jsonb_array_length(${refunds.flags}) > 0`;

/** Statuses of an order still waiting for money (CASH-08). */
export const UNPAID_STATUSES = ['unpaid', 'partially_paid'] as const;

/** Reads what a session took in, for its report and its expected cash (CASH-03, 05, 07). */
@Injectable()
export class CashReportRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * Code of the document of each cash book line (M3-41), by line id: the voucher's code, the
   * refund's code, or the invoice number of the order a sale or tip was paid for.
   */
  async documentCodes(
    lines: readonly {
      id: string;
      voucherId: string;
      sourceType: string | null;
      sourceId: string | null;
    }[],
    executor: Executor = this.db,
  ): Promise<Map<string, string>> {
    const ids = (type: string) => [
      ...new Set(
        lines.flatMap((line) => (line.sourceType === type && line.sourceId ? [line.sourceId] : [])),
      ),
    ];
    const voucherIds = [...new Set(lines.map((line) => line.voucherId))];
    const refundIds = ids('refund');
    const paymentIds = ids('payment');
    const vouchers =
      voucherIds.length === 0
        ? []
        : await executor
            .select({ id: cashVouchers.id, code: cashVouchers.code })
            .from(cashVouchers)
            .where(inArray(cashVouchers.id, voucherIds));
    const refundRows =
      refundIds.length === 0
        ? []
        : await executor
            .select({ id: refunds.id, code: refunds.code })
            .from(refunds)
            .where(inArray(refunds.id, refundIds));
    const paymentRows =
      paymentIds.length === 0
        ? []
        : await executor
            .select({ id: payments.id, code: orders.invoiceNumber })
            .from(payments)
            .innerJoin(orders, eq(orders.id, payments.orderId))
            .where(inArray(payments.id, paymentIds));
    const byVoucher = new Map(vouchers.map((row) => [row.id, row.code]));
    const bySource = new Map(
      [...refundRows, ...paymentRows].flatMap((row) => (row.code ? [[row.id, row.code]] : [])),
    );
    const result = new Map<string, string>();
    for (const line of lines) {
      const code =
        byVoucher.get(line.voucherId) ?? (line.sourceId ? bySource.get(line.sourceId) : undefined);
      if (code) {
        result.set(line.id, code);
      }
    }
    return result;
  }

  async figures(sessionId: string, executor: Executor = this.db): Promise<SessionFigures> {
    const methodRows = await executor
      .select({
        method: payments.method,
        amount: sum(payments.amount),
        tips: sum(payments.tipAmount),
      })
      .from(payments)
      .where(eq(payments.cashSessionId, sessionId))
      .groupBy(payments.method);
    const [orderRow] = await executor
      .select({
        paid: sql<number>`count(*) filter (where ${orders.paymentStatus} not in ('unpaid', 'partially_paid') and ${orders.status} <> 'voided')`,
        voided: sql<number>`count(*) filter (where ${orders.status} = 'voided')`,
        unpaid: sql<number>`count(*) filter (where ${orders.paymentStatus} in ('unpaid', 'partially_paid') and ${orders.status} <> 'voided')`,
        discounts: sql<number>`coalesce(sum(${orders.itemDiscount} + ${orders.orderDiscountAmount}) filter (where ${orders.status} <> 'voided'), 0)`,
      })
      .from(orders)
      .where(eq(orders.cashSessionId, sessionId));
    const [refundRow] = await executor
      .select({ amount: sum(refunds.amount) })
      .from(refunds)
      .where(and(eq(refunds.cashSessionId, sessionId), eq(refunds.method, 'cash')));
    const entryRows = await executor
      .select({ kind: cashEntries.kind, amount: sum(cashEntries.amount) })
      .from(cashEntries)
      .where(eq(cashEntries.cashSessionId, sessionId))
      .groupBy(cashEntries.kind);
    const counts = await executor
      .select({
        denomination: cashSessionCounts.denomination,
        quantity: cashSessionCounts.quantity,
      })
      .from(cashSessionCounts)
      .where(eq(cashSessionCounts.cashSessionId, sessionId));
    const byKind = new Map(entryRows.map((row) => [row.kind, toNumber(row.amount)]));
    return {
      orderCount: toNumber(orderRow?.paid),
      revenue: methodRows.reduce((total, row) => total + toNumber(row.amount), 0),
      byMethod: methodRows.map((row) => ({ method: row.method, amount: toNumber(row.amount) })),
      tips: methodRows.reduce((total, row) => total + toNumber(row.tips), 0),
      discounts: toNumber(orderRow?.discounts),
      voidedOrders: toNumber(orderRow?.voided),
      cashRefunds: toNumber(refundRow?.amount),
      payIn: byKind.get('pay_in') ?? 0,
      payOut: -(byKind.get('pay_out') ?? 0),
      unpaidOrders: toNumber(orderRow?.unpaid),
      drawerMovement: entryRows.reduce((total, row) => total + toNumber(row.amount), 0),
      counts: counts.sort((a, b) => b.denomination - a.denomination),
    };
  }

  /** Unpaid orders still on a session (CASH-08). */
  async unpaidOrderIds(sessionId: string, executor: Executor = this.db): Promise<string[]> {
    const rows = await executor
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.cashSessionId, sessionId),
          inArray(orders.paymentStatus, [...UNPAID_STATUSES]),
          sql`${orders.status} <> 'voided'`,
        ),
      );
    return rows.map((row) => row.id);
  }

  /** Highest `seq` of a device up to which every command has arrived (04). */
  async contiguousSeq(deviceId: string, executor: Executor = this.db): Promise<number> {
    const [row] = await executor
      .select({ seq: deviceSyncStates.contiguousSeq })
      .from(deviceSyncStates)
      .where(eq(deviceSyncStates.deviceId, deviceId));
    return row?.seq ?? 0;
  }

  /** D-66: refunds of a session recorded with a flag to check, oldest first. */
  async flaggedRefunds(sessionId: string, executor: Executor = this.db): Promise<FlaggedRefund[]> {
    const rows = await executor
      .select({
        id: refunds.id,
        code: refunds.code,
        orderId: refunds.orderId,
        invoiceNumber: orders.invoiceNumber,
        amount: refunds.amount,
        cashSessionId: refunds.cashSessionId,
        flags: refunds.flags,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(and(eq(refunds.cashSessionId, sessionId), FLAGGED))
      .orderBy(asc(refunds.occurredAt), asc(refunds.id));
    return rows;
  }

  /** D-66: how many flagged refunds each session has (Admin BH3 list). */
  async flaggedRefundCounts(sessionIds: readonly string[]): Promise<Map<string, number>> {
    if (sessionIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ sessionId: refunds.cashSessionId, total: count() })
      .from(refunds)
      .where(and(inArray(refunds.cashSessionId, [...sessionIds]), FLAGGED))
      .groupBy(refunds.cashSessionId);
    return new Map(rows.map((row) => [row.sessionId ?? '', row.total]));
  }

  /** Payments taken in each session, tips and rounding excluded (Admin BH3 list). */
  async revenueBySession(sessionIds: readonly string[]): Promise<Map<string, number>> {
    if (sessionIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ sessionId: payments.cashSessionId, total: sum(payments.amount) })
      .from(payments)
      .where(inArray(payments.cashSessionId, [...sessionIds]))
      .groupBy(payments.cashSessionId);
    return new Map(rows.map((row) => [row.sessionId ?? '', Number(row.total ?? 0)]));
  }
}
