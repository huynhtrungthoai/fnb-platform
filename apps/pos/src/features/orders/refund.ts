import { planRefund } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { db } from '../../lib/db';
import { getLocalOrder, saveLocalOrder } from '../payment/order-history';
import { draftTotals } from '../sale/draft-store';
import { provisionalCode } from '../sync/document-codes';
import { receivedCode } from '../sync/received-codes';
import { syncEngine } from '../sync/sync-engine';

import type { PosDatabase } from '../../lib/db';
import type { LocalOrder, LocalRefund } from '../payment/order-history';
import type { StaffSession } from '../session/session-store';
import type { SyncEngine } from '../sync/sync-engine';
import type { SyncSnapshot } from '@fnb/contract';
import type { RefundPlan, RefundableLine } from '@fnb/pos-core';

/** Money the order took: what counts towards it, cash rounding and tips left out (15). */
export function paidAmountOf(order: LocalOrder): number {
  return order.payments.reduce((sum, payment) => sum + payment.amount, 0);
}

/** Money already given back on the device. */
export function refundedAmountOf(order: LocalOrder): number {
  return order.refunds.reduce((sum, refund) => sum + refund.amount, 0);
}

/** Lines of the order with what is still refundable on each (12 "Hoàn một phần"). */
export function refundableLines(
  order: LocalOrder,
  snapshot: SyncSnapshot | null,
): RefundableLine[] {
  const totals = draftTotals(order, snapshot);
  return order.cart.lines.map((line) => ({
    lineId: line.id,
    total: totals.lines.find((item) => item.lineId === line.id)?.total ?? 0,
    quantity: line.quantity,
    refundedQuantity: order.refunds
      .flatMap((refund) => refund.items)
      .filter((item) => item.lineId === line.id)
      .reduce((sum, item) => sum + item.quantity, 0),
  }));
}

/**
 * What a refund would give back, computed by `pos-core` exactly as the server will (the POS
 * never computes money itself). `selection: null` refunds the whole order.
 */
export function refundPlanOf(
  order: LocalOrder,
  snapshot: SyncSnapshot | null,
  selection: readonly { lineId: string; quantity: number }[] | null,
): RefundPlan {
  return planRefund({
    lines: refundableLines(order, snapshot),
    paidAmount: paidAmountOf(order),
    refundedAmount: refundedAmountOf(order),
    selection,
  });
}

/** True while something of the order can still be given back. */
export function canRefund(order: LocalOrder): boolean {
  return paidAmountOf(order) - refundedAmountOf(order) > 0;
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

/**
 * Gives money back on an order of this device (POS-23, PAY-20, 22; M3-39). The refund goes to
 * the outbox as `order.refund` (works offline) and is kept on the order with the device's
 * provisional code; the server answers the real code when it gets the command (M3-41).
 */
export async function giveRefund(
  order: LocalOrder,
  input: {
    plan: RefundPlan;
    reason: string;
    reasonId: string | null;
    approverUserId: string | null;
    approverName: string | null;
  },
  context: RefundContext,
): Promise<LocalOrder> {
  const { session, engine = syncEngine, database = db, now = new Date() } = context;
  const id = uuidv7();
  const entry = await engine.enqueue(
    'order.refund',
    order.id,
    {
      id,
      method: 'cash',
      items: input.plan.isFull
        ? null
        : input.plan.lines.map((line) => ({ itemId: line.lineId, quantity: line.quantity })),
      reason: input.reason,
      reasonId: input.reasonId,
      returnToStock: false,
      cashSessionId: context.cashSessionId,
      actorUserId: session.userId,
      approval: input.approverUserId
        ? { approverUserId: input.approverUserId, reason: input.reason }
        : null,
    },
    { deferPush: true },
  );
  const provisional = provisionalCode('refund', context.deviceCode, entry.seq);
  // One transaction with the code a running push may already have answered (M3-41).
  return database.transaction('rw', database.kv, database.orders, async () => {
    const refund: LocalRefund = {
      id,
      code: (await receivedCode(id, database)) ?? provisional,
      amount: input.plan.amount,
      isFull: input.plan.isFull,
      items: input.plan.lines,
      reason: input.reason,
      at: now.toISOString(),
      byName: session.fullName,
      approverName: input.approverName,
      cashSessionId: context.cashSessionId,
    };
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
