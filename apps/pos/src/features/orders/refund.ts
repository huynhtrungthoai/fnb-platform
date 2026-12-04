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
import type { LocalizedText, Order, SyncSnapshot } from '@fnb/contract';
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
 * Online, pushes the refund at once so the slip prints the server's code (M3-41); offline the
 * push fails quietly and the slip keeps the provisional code. Returns the order as stored.
 */
export async function settleRefundCode(
  order: LocalOrder,
  { engine = syncEngine, database = db }: { engine?: SyncEngine; database?: PosDatabase } = {},
): Promise<LocalOrder> {
  await engine.push();
  return (await getLocalOrder(order.id, database)) ?? order;
}

/**
 * How a refund of another device's order ended: `recorded` (the server answered its code),
 * `pending` (still in the outbox, the network dropped meanwhile) or `refused` (the server did
 * not record it; the device forgets it).
 */
export type BranchRefundOutcome =
  { status: 'recorded' | 'pending'; refund: LocalRefund } | { status: 'refused' };

/**
 * Gives money back on an order paid on another device of the branch (M3-42, D-60). Online
 * only: the order comes from the server. The command is the same `order.refund` through the
 * outbox, with this device's open shift (the cash leaves its drawer); the refund is kept in
 * `branch-refunds` for the shift summary, then pushed at once. The server answers a code only
 * when it records the refund, so no code after the push means it was refused.
 */
export async function giveBranchRefund(
  target: RefundTarget,
  input: RefundRequest,
  context: RefundContext,
): Promise<BranchRefundOutcome> {
  const { engine = syncEngine, database = db } = context;
  const { id, entry } = await enqueueRefund(target.orderId, input, context);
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
  await engine.push();
  const stored = (await listBranchRefunds(database)).find((row) => row.refund.id === id)?.refund;
  const open = (await engine.listOpen()).find((item) => item.id === entry.id);
  if ((await receivedCode(id, database)) === null && (!open || open.status === 'failed')) {
    await removeBranchRefund(id, database);
    return { status: 'refused' };
  }
  return {
    status: open ? 'pending' : 'recorded',
    refund: stored ?? refundRecord(id, provisional, input, context),
  };
}
