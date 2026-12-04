import { cashPaymentRounding, cashRoundingFromBranch } from '@fnb/pos-core';
import { getBusinessDate, uuidv7 } from '@fnb/utils';

import { db } from '../../lib/db';
import { networkStore } from '../../lib/network';
import { sendDraft } from '../orders/order-commands';
import { kitchenTicketsFor } from '../printing/kitchen-tickets';
import { draftTotals } from '../sale/draft-store';
import { syncEngine } from '../sync/sync-engine';
import { saveLocalOrder } from './order-history';
import { nextOfflineQueueNumber, queuePrefixOf } from './queue-number';

import type { PosDatabase } from '../../lib/db';
import type { DeviceRecord } from '../device/device-store';
import type { DraftOrder, LocalPayment } from '../sale/draft-schema';
import type { StaffSession } from '../session/session-store';
import type { LocalShift } from '../shift/shift-store';
import type { SyncEngine } from '../sync/sync-engine';
import type { LocalOrder } from './order-history';
import type { PaymentMethod, SyncSnapshot } from '@fnb/contract';

/** One payment as typed on the payment screen (POS-30, 31). */
export interface PaymentInput {
  method: PaymentMethod;
  /** What counts towards the order; at most what is still due. */
  amount: number;
  /** Cash handed over; cash only. */
  tendered: number | null;
  /** PAY-05: tip on top of the amount, outside the order total (D-54). */
  tip?: number;
  reference: string | null;
}

/** What the payment screen shows for an amount (POS-30; D-46). */
export interface PaymentFigures {
  total: number;
  paid: number;
  due: number;
  rounding: number;
  tip: number;
  /** What the customer pays at least: amount + rounding + tip (15 "API thanh toán"). */
  toCollect: number;
  change: number;
}

/** Due, rounding and change of a payment of `amount` by `method` (12 step 9). */
export function paymentFigures(
  draft: DraftOrder,
  snapshot: SyncSnapshot | null,
  input: Pick<PaymentInput, 'method' | 'amount' | 'tendered' | 'tip'>,
): PaymentFigures {
  const total = draftTotals(draft, snapshot).total;
  const paid = draft.payments.reduce((sum, payment) => sum + payment.amount, 0);
  const due = Math.max(total - paid, 0);
  const rounding = cashPaymentRounding(
    { method: input.method, amount: input.amount, due },
    cashRoundingFromBranch(snapshot?.settings),
  );
  const tip = Math.max(input.tip ?? 0, 0);
  const toCollect = input.amount + rounding + tip;
  const change =
    input.method === 'cash' && input.tendered !== null
      ? Math.max(input.tendered - toCollect, 0)
      : 0;
  return { total, paid, due, rounding, tip, toCollect, change };
}

/** Why a payment was not taken. */
export type PaymentProblem =
  'no_shift' | 'invalid_amount' | 'invalid_tip' | 'tendered_too_low' | 'method_unavailable';

export interface TakePaymentContext {
  snapshot: SyncSnapshot | null;
  device: DeviceRecord;
  session: StaffSession;
  shift: LocalShift | null;
  engine?: SyncEngine;
  database?: PosDatabase;
  now?: Date;
}

/** Result of a payment: the draft with the payment, and the paid order once nothing is due. */
export type TakePaymentResult =
  | { ok: true; draft: DraftOrder; paidOrder: LocalOrder | null }
  | { ok: false; problem: PaymentProblem };

/**
 * Takes one payment of the order on screen (POS-30, 31; PAY-01 → 04). The order is sent first
 * (`sendDraft`), then `payment.create`, all through the outbox so it works offline. When the
 * order is paid in full it is kept in the device history and, offline, gets a call number with
 * the device prefix (POS-09); online the server gives the number.
 */
export async function takePayment(
  draft: DraftOrder,
  input: PaymentInput,
  context: TakePaymentContext,
): Promise<TakePaymentResult> {
  const { snapshot, device, session, shift } = context;
  const engine = context.engine ?? syncEngine;
  const database = context.database ?? db;
  const now = context.now ?? new Date();
  if (shift?.status !== 'open') {
    return { ok: false, problem: 'no_shift' };
  }
  const methods = snapshot?.paymentMethods ?? [];
  const setting = methods.find((item) => item.method === input.method);
  if (input.method === 'qr' || setting?.isEnabled === false) {
    return { ok: false, problem: 'method_unavailable' };
  }
  const figures = paymentFigures(draft, snapshot, input);
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > figures.due) {
    return { ok: false, problem: 'invalid_amount' };
  }
  if (!Number.isSafeInteger(figures.tip)) {
    return { ok: false, problem: 'invalid_tip' };
  }
  const isCash = input.method === 'cash';
  const tendered = isCash ? (input.tendered ?? figures.toCollect) : null;
  if (tendered !== null && tendered < figures.toCollect) {
    return { ok: false, problem: 'tendered_too_low' };
  }

  const sent = await sendDraft(draft, {
    snapshot,
    deviceCode: device.code,
    actorUserId: session.userId,
    engine,
  });
  const isFull = input.amount === figures.due;
  const settings = snapshot?.settings;
  const businessDate = getBusinessDate(now, settings?.timezone, settings?.dayCutoffTime);
  const offlineNumber =
    isFull && networkStore.get() === 'offline'
      ? await nextOfflineQueueNumber(businessDate, database)
      : null;
  // D-63: the device splits the order per station now, prints those tickets and sends the split
  // with the payment, so the kitchen screen shows the same tickets (13 "Gửi bếp").
  const kitchenTickets = isFull ? kitchenTicketsFor(sent.cart.lines, snapshot) : [];
  const payment: LocalPayment = {
    id: uuidv7(),
    method: input.method,
    amount: input.amount,
    tendered,
    change: tendered === null ? 0 : tendered - figures.toCollect,
    roundingAmount: figures.rounding,
    tipAmount: figures.tip,
    reference: isCash ? null : input.reference,
    at: now.toISOString(),
    cashSessionId: shift.id,
  };
  await engine.enqueue('payment.create', draft.id, {
    id: payment.id,
    method: payment.method,
    amount: payment.amount,
    tendered: payment.tendered,
    tipAmount: payment.tipAmount,
    roundingAmount: payment.roundingAmount,
    reference: payment.reference,
    actorUserId: session.userId,
    approval: null,
    cashSessionId: shift.id,
    queueNumber: offlineNumber,
    kitchenTickets: kitchenTickets.length > 0 ? kitchenTickets : null,
  });
  const next: DraftOrder = {
    ...sent,
    payments: [...sent.payments, payment],
    updatedAt: now.toISOString(),
  };
  if (!isFull) {
    return { ok: true, draft: next, paidOrder: null };
  }
  const paidOrder: LocalOrder = {
    ...next,
    refunds: [],
    total: figures.total,
    queueNumber: offlineNumber,
    queuePrefix: offlineNumber === null ? null : queuePrefixOf(device.code, device.branchCode),
    cashierName: session.fullName,
    cashSessionId: shift.id,
    businessDate,
    paidAt: now.toISOString(),
    reprintCount: 0,
    kitchenTickets,
    kitchenReprintCount: 0,
  };
  await saveLocalOrder(paidOrder, database);
  await database.drafts.delete(draft.id);
  return { ok: true, draft: next, paidOrder };
}
