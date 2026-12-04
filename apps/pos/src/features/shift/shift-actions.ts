import { uuidv7 } from '@fnb/utils';

import { db } from '../../lib/db';
import { listBranchRefunds } from '../orders/branch-refunds';
import { listLocalOrders } from '../payment/order-history';
import { provisionalCode } from '../sync/document-codes';
import { receivedCode } from '../sync/received-codes';
import { snapshotStore } from '../sync/snapshot-store';
import { syncEngine } from '../sync/sync-engine';
import { readShift, saveShift, shiftStore, writeShift } from './shift-store';

import type { PosDatabase } from '../../lib/db';
import type { LocalOrder, LocalRefund } from '../payment/order-history';
import type { StaffSession } from '../session/session-store';
import type { SyncEngine } from '../sync/sync-engine';
import type { LocalShift, ShiftMovement } from './shift-store';
import type { PaymentMethod } from '@fnb/contract';

/** Vietnamese notes and coins counted in the drawer (CASH-01, CASH-05). */
export const DENOMINATIONS = [
  500_000, 200_000, 100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500,
] as const;

/** Total of a count by denomination. */
export function countTotal(counts: Readonly<Record<number, number>>): number {
  return Object.entries(counts).reduce((sum, [note, quantity]) => sum + Number(note) * quantity, 0);
}

interface ActionContext {
  session: StaffSession;
  engine?: SyncEngine;
  database?: PosDatabase;
  now?: Date;
  /** Code of this device, for provisional codes (M3-41); read from the snapshot by default. */
  deviceCode?: string | null;
}

const deviceCodeOf = (context: ActionContext): string | null =>
  context.deviceCode === undefined
    ? (snapshotStore.get()?.device.code ?? null)
    : context.deviceCode;

/** Opens a shift on the device with the counted float (CASH-01); works offline. */
export async function openShiftOnDevice(
  openingFloat: number,
  context: ActionContext,
): Promise<LocalShift> {
  const { session, engine = syncEngine, database = db, now = new Date() } = context;
  const id = uuidv7();
  const entry = await engine.enqueue(
    'cash_session.open',
    id,
    { id, openingFloat, actorUserId: session.userId, approval: null },
    { deferPush: true },
  );
  const provisional = provisionalCode('cash_session', deviceCodeOf(context), entry.seq);
  // In one transaction with the code a running push may already have answered (M3-41).
  const shift = await database.transaction('rw', database.kv, async () => {
    const opened: LocalShift = {
      id,
      code: (await receivedCode(id, database)) ?? provisional,
      status: 'open',
      openedAt: now.toISOString(),
      openedBy: session.userId,
      openedByName: session.fullName,
      openingFloat,
      movements: [],
      closedAt: null,
      countedAmount: null,
      note: null,
    };
    await writeShift(opened, database);
    return opened;
  });
  shiftStore.set(shift);
  void engine.push();
  return shift;
}

/** A pay-in or pay-out of the drawer (CASH-04), approved on the spot when above the limit. */
export async function recordMovement(
  shift: LocalShift,
  movement: {
    kind: ShiftMovement['kind'];
    amount: number;
    reason: string;
    approverUserId: string | null;
  },
  context: ActionContext,
): Promise<LocalShift> {
  const { session, engine = syncEngine, database = db, now = new Date() } = context;
  const id = uuidv7();
  const entry = await engine.enqueue(
    'cash_session.movement',
    shift.id,
    {
      id,
      kind: movement.kind,
      amount: movement.amount,
      reason: movement.reason,
      actorUserId: session.userId,
      approval: movement.approverUserId
        ? { approverUserId: movement.approverUserId, reason: movement.reason }
        : null,
    },
    { deferPush: true },
  );
  const provisional = provisionalCode(movement.kind, deviceCodeOf(context), entry.seq);
  // Read, add and save in one transaction with the codes a running push may already have
  // answered: neither the voucher's code nor the session's is lost (M3-41).
  const next = await database.transaction('rw', database.kv, async () => {
    const stored = await readShift(database);
    const base = stored?.id === shift.id ? stored : shift;
    const updated: LocalShift = {
      ...base,
      movements: [
        ...base.movements,
        {
          id,
          ...movement,
          at: now.toISOString(),
          byName: session.fullName,
          code: (await receivedCode(id, database)) ?? provisional,
        },
      ],
    };
    await writeShift(updated, database);
    return updated;
  });
  shiftStore.set(next);
  void engine.push();
  return next;
}

/**
 * Closes the shift with the counted cash (CASH-05 → 07). `lastSeq` is the last outbox command
 * of the shift: the server keeps the shift `syncing` until it has all of them (14).
 */
export async function closeShiftOnDevice(
  shift: LocalShift,
  input: { counts: Readonly<Record<number, number>>; note: string | null },
  { session, engine = syncEngine, database = db, now = new Date() }: ActionContext,
): Promise<LocalShift> {
  const lastSeq = (await engine.outbox.getStats()).lastSeq;
  const counts = Object.entries(input.counts)
    .filter(([, quantity]) => quantity > 0)
    .map(([denomination, quantity]) => ({ denomination: Number(denomination), quantity }));
  await engine.enqueue('cash_session.close', shift.id, {
    counts,
    countedAmount: countTotal(input.counts),
    note: input.note,
    lastSeq,
    actorUserId: session.userId,
    approval: null,
  });
  const closed: LocalShift = {
    ...shift,
    status: 'closed',
    closedAt: now.toISOString(),
    countedAmount: countTotal(input.counts),
    note: input.note,
  };
  await saveShift(closed, database);
  return closed;
}

/** Moves the parked (unpaid) orders of the shift to the next one (CASH-08). */
export async function carryOverOrders(
  shift: LocalShift,
  { session, engine = syncEngine }: ActionContext,
  approverUserId: string | null,
): Promise<void> {
  await engine.enqueue('cash_session.carry_over', shift.id, {
    actorUserId: session.userId,
    approval: approverUserId ? { approverUserId, reason: 'carry over' } : null,
  });
}

/** What the device knows of a shift, from its own orders and movements (CASH-03, 07). */
export interface ShiftSummary {
  orderCount: number;
  revenue: number;
  byMethod: { method: PaymentMethod; amount: number }[];
  cashSales: number;
  /** PAY-05: cash tips stay in the drawer until paid to the staff (14). */
  cashTips: number;
  tips: number;
  payIns: number;
  payOuts: number;
  /** Cash given back from the drawer during the shift (PAY-20, M3-39). */
  cashRefunds: number;
  /** Null when the opening float is unknown (a shift taken from the snapshot). */
  expectedCash: number | null;
}

/**
 * Sums the device's paid orders and movements of the shift, and the refunds it gave on other
 * devices' orders (M3-42): their cash also left this drawer.
 */
export function summarizeShift(
  shift: LocalShift,
  orders: readonly LocalOrder[],
  branchRefunds: readonly LocalRefund[] = [],
): ShiftSummary {
  const byMethod = new Map<PaymentMethod, number>();
  let cashSales = 0;
  let cashTips = 0;
  let tips = 0;
  let orderCount = 0;
  let revenue = 0;
  let cashRefunds = branchRefunds
    .filter((refund) => refund.cashSessionId === shift.id)
    .reduce((sum, refund) => sum + refund.amount, 0);
  for (const order of orders) {
    cashRefunds += order.refunds
      .filter((refund) => refund.cashSessionId === shift.id)
      .reduce((sum, refund) => sum + refund.amount, 0);
    const payments = order.payments.filter((payment) => payment.cashSessionId === shift.id);
    if (payments.length === 0) {
      continue;
    }
    orderCount += 1;
    for (const payment of payments) {
      revenue += payment.amount;
      byMethod.set(payment.method, (byMethod.get(payment.method) ?? 0) + payment.amount);
      tips += payment.tipAmount;
      if (payment.method === 'cash') {
        cashSales += payment.amount + payment.roundingAmount;
        cashTips += payment.tipAmount;
      }
    }
  }
  const payIns = shift.movements
    .filter((item) => item.kind === 'pay_in')
    .reduce((sum, item) => sum + item.amount, 0);
  const payOuts = shift.movements
    .filter((item) => item.kind === 'pay_out')
    .reduce((sum, item) => sum + item.amount, 0);
  return {
    orderCount,
    revenue,
    byMethod: [...byMethod.entries()].map(([method, amount]) => ({ method, amount })),
    cashSales,
    cashTips,
    tips,
    payIns,
    payOuts,
    cashRefunds,
    expectedCash:
      shift.openingFloat === null
        ? null
        : shift.openingFloat + cashSales + cashTips - cashRefunds + payIns - payOuts,
  };
}

/** The summary of a shift from the orders stored on the device. */
export async function loadShiftSummary(
  shift: LocalShift,
  database: PosDatabase = db,
): Promise<ShiftSummary> {
  return summarizeShift(
    shift,
    await listLocalOrders(database),
    (await listBranchRefunds(database)).map((row) => row.refund),
  );
}
