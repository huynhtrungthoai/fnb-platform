import { calculateTotals, CALC_VERSION } from '@fnb/pos-core';

import { branchPricing } from '../sale/draft-store';
import { nextInvoiceNumber } from '../sync/counters';
import { syncEngine } from '../sync/sync-engine';

import type { DraftOrder, SyncedOrder } from '../sale/draft-schema';
import type { SyncEngine } from '../sync/sync-engine';
import type { Discount, OrderLine, SyncSnapshot } from '@fnb/contract';

/** What sending an order needs from the device and the person working. */
export interface OrderCommandContext {
  snapshot: SyncSnapshot | null;
  deviceCode: string;
  actorUserId: string;
  engine?: SyncEngine;
}

/** The cart part of `order.create` / `order.update`, without the total. */
function draftPayload(order: DraftOrder) {
  return {
    orderType: order.orderType,
    lines: order.cart.lines,
    note: order.cart.note,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    guestCount: order.guestCount,
    surcharges: order.surcharges,
  };
}

/** Changes when anything sent with `order.create` / `order.update` changes. */
export function draftSignature(order: DraftOrder): string {
  const payload = draftPayload(order);
  return JSON.stringify({
    ...payload,
    lines: payload.lines.map((line) => ({ ...line, discount: null })),
  });
}

/**
 * The total the server will compute for a cart command: it keeps the discounts it already holds
 * for lines it knows and ignores the ones sent (12, "API đơn hàng").
 */
function serverTotal(
  order: DraftOrder,
  snapshot: SyncSnapshot | null,
  lineDiscounts: Readonly<Record<string, Discount | null>>,
  orderDiscount: Discount | null,
): number {
  const lines: OrderLine[] = order.cart.lines.map((line) => ({
    ...line,
    discount: lineDiscounts[line.id] ?? null,
  }));
  return calculateTotals({
    lines,
    orderDiscount,
    surcharges: order.surcharges,
    settings: branchPricing(snapshot),
  }).total;
}

const approvalOf = (approverUserId: string | null, reason: string) =>
  approverUserId ? { approverUserId, reason } : null;

/**
 * Sends what changed on a draft to the outbox (SYNC-03): `order.create` the first time (with a
 * new invoice number), `order.update` when the cart changed, then one command per discount that
 * changed (POS-10, 11). Returns the draft with what the server now holds.
 */
export async function sendDraft(
  order: DraftOrder,
  context: OrderCommandContext,
): Promise<DraftOrder> {
  const engine = context.engine ?? syncEngine;
  const versions = {
    catalogVersion: context.snapshot?.menu.version ?? 0,
    calcVersion: CALC_VERSION,
  };
  const actor = { actorUserId: context.actorUserId, approval: null };
  const signature = draftSignature(order);
  let synced: SyncedOrder = order.synced ?? {
    signature: '',
    lineDiscounts: {},
    orderDiscount: null,
  };
  let invoiceNumber = order.invoiceNumber;
  const lineIds = new Set(order.cart.lines.map((line) => line.id));
  const keptDiscounts = Object.fromEntries(
    Object.entries(synced.lineDiscounts).filter(([id]) => lineIds.has(id)),
  );

  if (order.synced === null || invoiceNumber === null) {
    invoiceNumber ??= await nextInvoiceNumber(context.deviceCode);
    await engine.enqueue(
      'order.create',
      order.id,
      {
        id: order.id,
        invoiceNumber,
        ...draftPayload(order),
        clientTotal: serverTotal(order, context.snapshot, {}, null),
        ...actor,
      },
      versions,
    );
    synced = { signature, lineDiscounts: {}, orderDiscount: null };
  } else if (synced.signature !== signature) {
    await engine.enqueue(
      'order.update',
      order.id,
      {
        ...draftPayload(order),
        clientTotal: serverTotal(order, context.snapshot, keptDiscounts, synced.orderDiscount),
        ...actor,
      },
      versions,
    );
    synced = { ...synced, signature, lineDiscounts: keptDiscounts };
  }

  for (const line of order.cart.lines) {
    const wanted = line.discount ?? null;
    const held = synced.lineDiscounts[line.id] ?? null;
    if (JSON.stringify(wanted) === JSON.stringify(held)) {
      continue;
    }
    const meta = order.lineDiscounts[line.id];
    await engine.enqueue(
      'order.discount_item',
      order.id,
      {
        itemId: line.id,
        discount: wanted,
        reason: wanted ? (meta?.reason ?? null) : null,
        reasonId: wanted ? (meta?.reasonId ?? null) : null,
        actorUserId: context.actorUserId,
        approval: wanted && meta ? approvalOf(meta.approverUserId, meta.reason) : null,
      },
      versions,
    );
    synced = { ...synced, lineDiscounts: { ...synced.lineDiscounts, [line.id]: wanted } };
  }

  const wantedOrder = order.orderDiscount?.discount ?? null;
  if (JSON.stringify(wantedOrder) !== JSON.stringify(synced.orderDiscount)) {
    const meta = order.orderDiscount;
    await engine.enqueue(
      'order.discount_order',
      order.id,
      {
        discount: wantedOrder,
        reason: meta?.reason ?? null,
        reasonId: meta?.reasonId ?? null,
        actorUserId: context.actorUserId,
        approval: meta ? approvalOf(meta.approverUserId, meta.reason) : null,
      },
      versions,
    );
    synced = { ...synced, orderDiscount: wantedOrder };
  }

  return { ...order, invoiceNumber, synced };
}

/** Drops a draft the server already holds (D-49: no permission beyond selling). */
export async function discardDraft(order: DraftOrder, context: OrderCommandContext): Promise<void> {
  if (order.synced === null) {
    return;
  }
  await (context.engine ?? syncEngine).enqueue('order.discard', order.id, {
    actorUserId: context.actorUserId,
    approval: null,
  });
}
