import { planRefund } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { db } from '../../lib/db';
import { getLocalOrder, saveLocalOrder } from '../payment/order-history';
import { draftTotals } from '../sale/draft-store';
import { provisionalCode } from '../sync/document-codes';
import { receivedCode } from '../sync/received-codes';
import { syncEngine } from '../sync/sync-engine';
import { addBranchRefund, listBranchRefunds, removeBranchRefund } from './branch-refunds';

import type { PosDatabase } from '../../lib/db';
import type { LocalOrder, LocalRefund } from '../payment/order-history';
import type { StaffSession } from '../session/session-store';
import type { SyncEngine } from '../sync/sync-engine';
import type { LocalizedText, Order, Refund, SyncSnapshot } from '@fnb/contract';
import type { RefundPlan, RefundableLine } from '@fnb/pos-core';

/** Money the order took: what counts towards it, cash rounding and tips left out (15). */
export function paidAmountOf(order: LocalOrder): number {
  return order.payments.reduce((sum, payment) => sum + payment.amount, 0);
}

/** Money already given back on the device. */
export function refundedAmountOf(order: LocalOrder): number {
  return order.refunds.reduce((sum, refund) => sum + refund.amount, 0);
}

/** A line of an order to refund, with its name for the screen and the slip. */
export interface RefundTargetLine extends RefundableLine {
  name: LocalizedText;
}

/**
 * What the refund dialog needs of an order, from the device (M3-39) or from the server for an
 * order of another device (M3-42).
 */
export interface RefundTarget {
  orderId: string;
  invoiceNumber: string;
  lines: RefundTargetLine[];
  /** Money the order took, cash rounding and tips left out. */
  paidAmount: number;
  refundedAmount: number;
}

/** An order of this device as a refund target (12 "Hoàn một phần"). */
export function refundTargetOfLocal(
  order: LocalOrder,
  snapshot: SyncSnapshot | null,
): RefundTarget {
  const totals = draftTotals(order, snapshot);
  return {
    orderId: order.id,
    invoiceNumber: order.invoiceNumber ?? '',
    lines: order.cart.lines.map((line) => ({
      lineId: line.id,
      name: line.name,
      total: totals.lines.find((item) => item.lineId === line.id)?.total ?? 0,
      quantity: line.quantity,
      refundedQuantity: order.refunds
        .flatMap((refund) => refund.items)
        .filter((item) => item.lineId === line.id)
        .reduce((sum, item) => sum + item.quantity, 0),
    })),
    paidAmount: paidAmountOf(order),
    refundedAmount: refundedAmountOf(order),
  };
}

/**
 * An order read from the server (another device's, M3-42): the money and refunded quantities
 * are the server's own. A voided line has nothing left to give back.
 */
export function refundTargetOfServer(order: Order): RefundTarget {
  return {
    orderId: order.id,
    invoiceNumber: order.invoiceNumber,
    lines: order.lines.map((line) => ({
      lineId: line.id,
      name: line.name,
      total: line.lineTotal,
      quantity: line.quantity,
      refundedQuantity: line.status === 'voided' ? line.quantity : line.refundedQuantity,
    })),
    paidAmount: order.paidAmount,
    refundedAmount: order.refundedAmount,
  };
}

/**
 * An order of this device seen with the server's state (D-62): another device may have refunded
 * it. Lines, money and refunded quantities take the larger of the device's and the server's
 * figures, the server's counting this device's refunds it has not recorded yet, so the dialog
 * never offers more than either knows is left. Without the server's copy (offline, not synced
 * yet) the device's own figures stand.
 */
export function refundTargetOfOwn(
  order: LocalOrder,
  snapshot: SyncSnapshot | null,
  server: { order: Order | null; refunds: readonly Refund[] | null } | null,
): RefundTarget {
  const local = refundTargetOfLocal(order, snapshot);
  if (!server?.order || !server.refunds) {
    return local;
  }
  const fromServer = refundTargetOfServer(server.order);
  const recorded = new Set(server.refunds.map((refund) => refund.id));
  const unrecorded = order.refunds.filter((refund) => !recorded.has(refund.id));
  const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
  return {
    ...local,
    lines: local.lines.map((line) => {
      const onServer = fromServer.lines.find((row) => row.lineId === line.lineId);
      const pending = sum(
        unrecorded
          .flatMap((refund) => refund.items)
          .filter((item) => item.lineId === line.lineId)
          .map((item) => item.quantity),
      );
      return {
        ...line,
        refundedQuantity: Math.min(
          line.quantity,
          Math.max(line.refundedQuantity, (onServer?.refundedQuantity ?? 0) + pending),
        ),
      };
    }),
    paidAmount: Math.max(local.paidAmount, fromServer.paidAmount),
    refundedAmount: Math.max(
      local.refundedAmount,
      fromServer.refundedAmount + sum(unrecorded.map((refund) => refund.amount)),
    ),
  };
}

/** Refunds of the order the server knows and this device does not (given on another device). */
export function refundsElsewhere(order: LocalOrder, refunds: readonly Refund[] | null): Refund[] {
  const own = new Set(order.refunds.map((refund) => refund.id));
  return (refunds ?? []).filter((refund) => !own.has(refund.id));
}

/** True when two refund plans give back the same lines and money. */
export function isSamePlan(a: RefundPlan, b: RefundPlan): boolean {
  return (
    a.amount === b.amount &&
    a.isFull === b.isFull &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, index) => {
      const other = b.lines[index];
      return other?.lineId === line.lineId && other.quantity === line.quantity;
    })
  );
}

/**
 * What a refund would give back, computed by `pos-core` exactly as the server will (the POS
 * never computes money itself). `selection: null` refunds the whole order.
 */
export function refundPlanOf(
  target: RefundTarget,
  selection: readonly { lineId: string; quantity: number }[] | null,
): RefundPlan {
  return planRefund({
    lines: target.lines,
    paidAmount: target.paidAmount,
    refundedAmount: target.refundedAmount,
    selection,
  });
}

/** True while something of the order can still be given back. */
export function canRefund(target: RefundTarget): boolean {
  return target.paidAmount - target.refundedAmount > 0;
}

/** What the cashier chose in the refund dialog. */
export interface RefundRequest {
  plan: RefundPlan;
  reason: string;
  reasonId: string | null;
  approverUserId: string | null;
  approverName: string | null;
}

interface RefundContext {
  session: StaffSession;
  /** Open shift of the device: refunded cash comes out of its drawer (PAY-20). */
  cashSessionId: string;
  deviceCode: string | null;
  /**
   * D-62: the device is online and waits for the server's answer before the cash moves; the
   * server rejects a refund above what is left and the device rolls it back.
   */
  isOnline?: boolean;
  engine?: SyncEngine;
  database?: PosDatabase;
  now?: Date;
}

/** Puts the `order.refund` command in the outbox; the caller stores the refund, then pushes. */
async function enqueueRefund(orderId: string, input: RefundRequest, context: RefundContext) {
  const { session, engine = syncEngine } = context;
  const id = uuidv7();
  const entry = await engine.enqueue(
    'order.refund',
    orderId,
    {
      id,
      method: 'cash',
      items: input.plan.isFull
        ? null
        : input.plan.lines.map((line) => ({ itemId: line.lineId, quantity: line.quantity })),
      reason: input.reason,
      reasonId: input.reasonId,
      // D-59: the cashier never returns stock; a manager decides it on Admin (M6).
      returnToStock: false,
      cashSessionId: context.cashSessionId,
      amount: input.plan.amount,
      isOnline: context.isOnline ?? false,
      actorUserId: session.userId,
      approval: input.approverUserId
        ? { approverUserId: input.approverUserId, reason: input.reason }
        : null,
    },
    { deferPush: true },
  );
  return { id, entry };
}

function refundRecord(
  id: string,
  code: string | null,
  input: RefundRequest,
  context: RefundContext,
): LocalRefund {
  return {
    id,
    code,
    amount: input.plan.amount,
    isFull: input.plan.isFull,
    items: input.plan.lines,
    reason: input.reason,
    at: (context.now ?? new Date()).toISOString(),
    byName: context.session.fullName,
    approverName: input.approverName,
    cashSessionId: context.cashSessionId,
  };
}

/**
 * Gives money back on an order of this device (POS-23, PAY-20, 22; M3-39). The refund goes to
 * the outbox as `order.refund` (works offline) and is kept on the order with the device's
 * provisional code; the server answers the real code when it gets the command (M3-41).
 */
export async function giveRefund(
  order: LocalOrder,
  input: RefundRequest,
  context: RefundContext,
): Promise<LocalOrder> {
  const { database = db } = context;
  const { id, entry } = await enqueueRefund(order.id, input, context);
  const provisional = provisionalCode('refund', context.deviceCode, entry.seq);
  // One transaction with the code a running push may already have answered (M3-41).
  return database.transaction('rw', database.kv, database.orders, async () => {
    const refund = refundRecord(
      id,
      (await receivedCode(id, database)) ?? provisional,
      input,
      context,
    );
    const stored = (await getLocalOrder(order.id, database)) ?? order;
    const next = { ...stored, refunds: [...stored.refunds, refund] };
    await saveLocalOrder(next, database);
    return next;
  });
}

/**
 * How a refund ended after its push (D-62): `recorded` (the server answered its code),
 * `pending` (still in the outbox: offline, or the network dropped; the cash is given and the
 * server records it later) or `refused` (an online refund the server did not record, above what
 * is left: the device rolled it back, no slip, the drawer keeps the cash).
 */
export type RefundOutcome =
  | { status: 'recorded' | 'pending'; refund: LocalRefund }
  | { status: 'refused'; errorCode: string | null };

type PushAnswer =
  { status: 'recorded' | 'pending' } | { status: 'refused'; errorCode: string | null };

/**
 * Pushes the `order.refund` command at once and reads what the server answered. Offline the
 * push fails quietly and the refund waits in the outbox. An online command that gets no answer
 * turns offline before the cash is given (D-62).
 */
async function pushRefund(
  refundId: string,
  context: Pick<RefundContext, 'engine' | 'database' | 'isOnline'>,
): Promise<PushAnswer> {
  const { engine = syncEngine, database = db, isOnline = false } = context;
  const entryOf = async () =>
    (await engine.listOpen()).find(
      (entry) => entry.type === 'order.refund' && entry.payload.id === refundId,
    );
  await engine.push();
  let open = await entryOf();
  if (open?.status === 'pending') {
    // A push already running took its batch before this command: push once more.
    await engine.push();
    open = await entryOf();
  }
  if (!isOnline) {
    return { status: open ? 'pending' : 'recorded' };
  }
  if (open?.status === 'failed') {
    await engine.dismissRejected(open.id);
    return { status: 'refused', errorCode: open.lastErrorCode };
  }
  if (open) {
    await engine.markOffline(open.id);
    return { status: 'pending' };
  }
  // The server answers a code only when it records the refund.
  return (await receivedCode(refundId, database)) === null
    ? { status: 'refused', errorCode: null }
    : { status: 'recorded' };
}

/**
 * Pushes a refund of an order of this device just stored by `giveRefund` (D-62). Online, the
 * server rejects it when it is above what is left: the refund is taken off the order (the shift
 * no longer counts it) and no slip is printed. Returns the order as stored and the outcome.
 */
export async function settleRefund(
  order: LocalOrder,
  refundId: string,
  context: Pick<RefundContext, 'engine' | 'database' | 'isOnline'> = {},
): Promise<{ order: LocalOrder; outcome: RefundOutcome }> {
  const { database = db } = context;
  const answer = await pushRefund(refundId, context);
  if (answer.status === 'refused') {
    const next = await database.transaction('rw', database.orders, async () => {
      const stored = (await getLocalOrder(order.id, database)) ?? order;
      const rolledBack = {
        ...stored,
        refunds: stored.refunds.filter((refund) => refund.id !== refundId),
      };
      await saveLocalOrder(rolledBack, database);
      return rolledBack;
    });
    return { order: next, outcome: answer };
  }
  const stored = (await getLocalOrder(order.id, database)) ?? order;
  const refund = stored.refunds.find((row) => row.id === refundId);
  return {
    order: stored,
    outcome: refund ? { status: answer.status, refund } : { status: 'refused', errorCode: null },
  };
}

/**
 * Gives money back on an order paid on another device of the branch (M3-42, D-60). Online
 * only: the order comes from the server. The command is the same `order.refund` through the
 * outbox, with this device's open shift (the cash leaves its drawer); the refund is kept in
 * `branch-refunds` for the shift summary, then pushed at once and waited on (D-62): refused,
 * it is dropped from `branch-refunds`.
 */
export async function giveBranchRefund(
  target: RefundTarget,
  input: RefundRequest,
  context: RefundContext,
): Promise<RefundOutcome> {
  const { database = db } = context;
  const online = { ...context, isOnline: true };
  const { id, entry } = await enqueueRefund(target.orderId, input, online);
  const provisional = provisionalCode('refund', context.deviceCode, entry.seq);
  await database.transaction('rw', database.kv, async () => {
    await addBranchRefund(
      {
        orderId: target.orderId,
        invoiceNumber: target.invoiceNumber,
        refund: refundRecord(id, (await receivedCode(id, database)) ?? provisional, input, context),
      },
      database,
    );
  });
  const answer = await pushRefund(id, online);
  if (answer.status === 'refused') {
    await removeBranchRefund(id, database);
    return answer;
  }
  const stored = (await listBranchRefunds(database)).find((row) => row.refund.id === id)?.refund;
  return { status: answer.status, refund: stored ?? refundRecord(id, provisional, input, context) };
}
