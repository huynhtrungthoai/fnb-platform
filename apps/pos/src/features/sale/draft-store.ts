import {
  addLine,
  buildOrderLine,
  calculateTotals,
  createCart,
  getDefaultSelection,
  pricingSettingsFromBranch,
  removeLine,
  setLineNote,
  setLineQuantity,
  setOrderNote,
} from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { createStore } from '../../lib/store';

import type { OrderType, SyncSnapshot } from '@fnb/contract';
import type { Cart, CartResult, MenuIndex, MenuProduct, OrderTotals } from '@fnb/pos-core';

/** The order being built on the sale screen (POS-01 → 03). */
export interface DraftOrder {
  id: string;
  orderType: OrderType;
  cart: Cart;
  createdAt: string;
}

/** A new, empty order. */
export function createDraft(orderType: OrderType = 'takeaway', now: Date = new Date()): DraftOrder {
  return { id: uuidv7(), orderType, cart: createCart(), createdAt: now.toISOString() };
}

/** The draft on screen; it lives in memory until it is paid. */
export const draftStore = createStore<DraftOrder>(createDraft());

/** Why a product could not go straight into the cart. */
export type AddProductResult = { ok: true } | { ok: false; reason: 'needs_picker' | 'invalid' };

function applyCart(result: CartResult): boolean {
  if (!result.ok) {
    return false;
  }
  draftStore.set((draft) => ({ ...draft, cart: result.cart }));
  return true;
}

/**
 * Adds a product with its default choices (12, "Thêm món vào đơn"): a product with one variant
 * and no options goes straight in; anything else needs the picker.
 */
export function addProductWithDefaults(
  menu: MenuIndex,
  product: MenuProduct,
  needsPicker: boolean,
  now: Date = new Date(),
): AddProductResult {
  if (needsPicker) {
    return { ok: false, reason: 'needs_picker' };
  }
  const built = buildOrderLine(menu, getDefaultSelection(menu, product, now), now, uuidv7());
  if (!built.ok) {
    return { ok: false, reason: 'invalid' };
  }
  return applyCart(addLine(draftStore.get().cart, built.line))
    ? { ok: true }
    : { ok: false, reason: 'invalid' };
}

/** POS-03: 0 removes a pending line. */
export function changeLineQuantity(lineId: string, quantity: number): boolean {
  return applyCart(setLineQuantity(draftStore.get().cart, lineId, quantity));
}

/** POS-20: a line not sent to the kitchen leaves the cart without a permission. */
export function removeCartLine(lineId: string): boolean {
  return applyCart(removeLine(draftStore.get().cart, lineId));
}

/** POS-03. */
export function changeLineNote(lineId: string, note: string | null): boolean {
  return applyCart(setLineNote(draftStore.get().cart, lineId, note));
}

/** POS-03. */
export function changeOrderNote(note: string | null): void {
  draftStore.set((draft) => ({ ...draft, cart: setOrderNote(draft.cart, note) }));
}

/** Dine in, takeaway or delivery. */
export function changeOrderType(orderType: OrderType): void {
  draftStore.set((draft) => ({ ...draft, orderType }));
}

/** Starts an empty order. */
export function resetDraft(): void {
  draftStore.set((draft) => createDraft(draft.orderType));
}

/** Totals of a draft with the branch settings of the snapshot (12, "Quy tắc tính tiền"). */
export function draftTotals(draft: DraftOrder, snapshot: SyncSnapshot | null): OrderTotals {
  return calculateTotals({
    lines: draft.cart.lines,
    settings: pricingSettingsFromBranch(
      snapshot?.settings ?? { serviceChargePercent: 0, taxRatePercent: 0 },
    ),
  });
}
