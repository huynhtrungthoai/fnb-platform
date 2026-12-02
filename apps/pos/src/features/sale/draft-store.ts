import {
  addLine,
  buildOrderLine,
  calculateTotals,
  createCart,
  getDefaultSelection,
  pricingSettingsFromBranch,
  removeLine,
  replaceLine,
  setLineNote,
  setLineQuantity,
  setOrderNote,
} from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { db } from '../../lib/db';
import { createStore } from '../../lib/store';
import { draftOrderSchema } from './draft-schema';

import type { PosDatabase } from '../../lib/db';
import type { AppliedDiscount, DraftOrder } from './draft-schema';
import type { OrderLine, OrderType, Surcharge, SyncSnapshot } from '@fnb/contract';
import type {
  CartResult,
  MenuIndex,
  MenuProduct,
  OrderTotals,
  ProductSelection,
} from '@fnb/pos-core';

export type { DraftOrder } from './draft-schema';

/** Key of the order on screen, kept so a reload does not lose it. */
const ACTIVE_KEY = 'active-draft';

/** A new, empty order. */
export function createDraft(orderType: OrderType = 'takeaway', now: Date = new Date()): DraftOrder {
  return {
    id: uuidv7(),
    orderType,
    cart: createCart(),
    invoiceNumber: null,
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    guestCount: null,
    surcharges: [],
    lineDiscounts: {},
    orderDiscount: null,
    synced: null,
    payments: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/** The order on screen. */
export const draftStore = createStore<DraftOrder>(createDraft());

/** Changes the order on screen. */
export function updateDraft(change: (draft: DraftOrder) => DraftOrder): void {
  draftStore.set((draft) => ({ ...change(draft), updatedAt: new Date().toISOString() }));
}

/** True when the draft holds nothing worth keeping. */
export function isDraftEmpty(draft: DraftOrder): boolean {
  return draft.cart.lines.length === 0 && draft.synced === null;
}

/** Reads the order that was on screen before a reload; damaged data counts as none. */
export async function loadActiveDraft(database: PosDatabase = db): Promise<void> {
  const parsed = draftOrderSchema.safeParse((await database.kv.get(ACTIVE_KEY))?.value);
  if (parsed.success) {
    draftStore.set(parsed.data);
  }
}

/** Keeps the order on screen in the local database at every change. */
export function persistActiveDraft(database: PosDatabase = db): () => void {
  return draftStore.subscribe(() => {
    void database.kv.put({ key: ACTIVE_KEY, value: draftStore.get() });
  });
}

/** Why a product could not go straight into the cart. */
export type AddProductResult = { ok: true } | { ok: false; reason: 'needs_picker' | 'invalid' };

function applyCart(result: CartResult): boolean {
  if (!result.ok) {
    return false;
  }
  updateDraft((draft) => ({ ...draft, cart: result.cart }));
  return true;
}

/** Adds a built selection to the cart (merged with an equal pending line). */
export function addSelection(
  menu: MenuIndex,
  selection: ProductSelection,
  now = new Date(),
): boolean {
  const built = buildOrderLine(menu, selection, now, uuidv7());
  return built.ok && applyCart(addLine(draftStore.get().cart, built.line));
}

/** POS-04: replaces a pending line with the new choices, keeping its place and discount. */
export function replaceSelection(
  menu: MenuIndex,
  line: OrderLine,
  selection: ProductSelection,
  now = new Date(),
): boolean {
  const built = buildOrderLine(menu, selection, now, line.id);
  return built.ok && applyCart(replaceLine(draftStore.get().cart, line.id, built.line));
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
  return addSelection(menu, getDefaultSelection(menu, product, now), now)
    ? { ok: true }
    : { ok: false, reason: 'invalid' };
}

/** POS-03: 0 removes a pending line. */
export function changeLineQuantity(lineId: string, quantity: number): boolean {
  return applyCart(setLineQuantity(draftStore.get().cart, lineId, quantity));
}

/** POS-20: a line not sent to the kitchen leaves the cart without a permission. */
export function removeCartLine(lineId: string): boolean {
  const done = applyCart(removeLine(draftStore.get().cart, lineId));
  if (done) {
    updateDraft((draft) => {
      const lineDiscounts = Object.fromEntries(
        Object.entries(draft.lineDiscounts).filter(([id]) => id !== lineId),
      );
      return { ...draft, lineDiscounts };
    });
  }
  return done;
}

/** POS-03. */
export function changeLineNote(lineId: string, note: string | null): boolean {
  return applyCart(setLineNote(draftStore.get().cart, lineId, note));
}

/** POS-03. */
export function changeOrderNote(note: string | null): void {
  updateDraft((draft) => ({ ...draft, cart: setOrderNote(draft.cart, note) }));
}

/** Dine in, takeaway or delivery. */
export function changeOrderType(orderType: OrderType): void {
  updateDraft((draft) => ({ ...draft, orderType }));
}

/** POS-06, POS-07: who the order is for and how many guests; phase 1 keeps them on the order. */
export function changeCustomer(customer: {
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  guestCount: number | null;
}): void {
  updateDraft((draft) => ({ ...draft, ...customer }));
}

/** Starts an empty order of the same type. */
export function resetDraft(): void {
  draftStore.set(createDraft(draftStore.get().orderType));
}

/** The pricing settings of the branch in the snapshot (D-28, D-46). */
export function branchPricing(snapshot: SyncSnapshot | null) {
  return pricingSettingsFromBranch(
    snapshot?.settings ?? { serviceChargePercent: 0, taxRatePercent: 0 },
  );
}

/** Totals of a draft with the branch settings of the snapshot (12, "Quy tắc tính tiền"). */
export function draftTotals(draft: DraftOrder, snapshot: SyncSnapshot | null): OrderTotals {
  return calculateTotals({
    lines: draft.cart.lines,
    orderDiscount: draft.orderDiscount?.discount ?? null,
    surcharges: draft.surcharges,
    settings: branchPricing(snapshot),
  });
}

/** POS-10: a line discount with its reason and approver; null removes it. */
export function changeLineDiscount(lineId: string, applied: AppliedDiscount | null): void {
  updateDraft((draft) => {
    const lineDiscounts = Object.fromEntries(
      Object.entries(draft.lineDiscounts).filter(([id]) => id !== lineId),
    );
    return {
      ...draft,
      cart: {
        ...draft.cart,
        lines: draft.cart.lines.map((line) =>
          line.id === lineId ? { ...line, discount: applied?.discount ?? null } : line,
        ),
      },
      lineDiscounts: applied ? { ...lineDiscounts, [lineId]: applied } : lineDiscounts,
    };
  });
}

/** POS-11: the order discount; null removes it. */
export function changeOrderDiscount(applied: AppliedDiscount | null): void {
  updateDraft((draft) => ({ ...draft, orderDiscount: applied }));
}

/** POS-14. */
export function changeSurcharges(surcharges: Surcharge[]): void {
  updateDraft((draft) => ({ ...draft, surcharges }));
}
