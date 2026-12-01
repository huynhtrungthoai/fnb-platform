import { ORDER_LINE_MAX_QUANTITY } from '@fnb/contract';

import { normalizeNote } from './selection.js';

import type { OrderLine } from '@fnb/contract';

/** The order being built on POS: its lines and the order note (POS-03). */
export interface Cart {
  lines: OrderLine[];
  note: string | null;
}

/** Why a cart change was refused. */
export type CartErrorCode = 'line_not_found' | 'line_locked' | 'invalid_quantity';

/** Result of a cart change; the cart is never mutated. */
export type CartResult = { ok: true; cart: Cart } | { ok: false; code: CartErrorCode };

/** An empty cart. */
export function createCart(): Cart {
  return { lines: [], note: null };
}

/**
 * What makes two lines "the same" (12, "Trùng cấu hình"): product, variant, options with their
 * counts, note, unit price and discount. Lines that match are merged while still pending.
 */
export function getLineKey(line: OrderLine): string {
  const modifiers = [...line.modifiers]
    .map((modifier) => `${modifier.groupId}:${modifier.modifierId}x${modifier.quantity}`)
    .sort()
    .join(',');
  return JSON.stringify([
    line.productId,
    line.variantId,
    modifiers,
    line.note,
    line.unitPrice,
    line.discount,
  ]);
}

/** Lines not yet sent to the kitchen can change; later ones only through the order states. */
export function isLineEditable(line: OrderLine): boolean {
  return line.status === 'pending';
}

function isValidQuantity(quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= ORDER_LINE_MAX_QUANTITY;
}

/**
 * Puts `line` at `index` (or appends it), merging it into an earlier pending line with the same
 * key. The earlier line keeps its id and position.
 */
function placeLine(lines: readonly OrderLine[], line: OrderLine, index: number): CartResult {
  const key = getLineKey(line);
  const twin = lines.find(
    (candidate) =>
      candidate.id !== line.id && isLineEditable(candidate) && getLineKey(candidate) === key,
  );
  const rest = lines.filter((candidate) => candidate.id !== line.id);
  if (!twin) {
    const next = [...rest];
    next.splice(Math.min(index, next.length), 0, line);
    return { ok: true, cart: { lines: next, note: null } };
  }
  const quantity = twin.quantity + line.quantity;
  if (!isValidQuantity(quantity)) {
    return { ok: false, code: 'invalid_quantity' };
  }
  return {
    ok: true,
    cart: {
      lines: rest.map((candidate) =>
        candidate.id === twin.id ? { ...twin, quantity } : candidate,
      ),
      note: null,
    },
  };
}

function withNote(result: CartResult, note: string | null): CartResult {
  return result.ok ? { ok: true, cart: { ...result.cart, note } } : result;
}

/** Adds a line (POS-02); an identical pending line takes the quantity instead. */
export function addLine(cart: Cart, line: OrderLine): CartResult {
  if (!isValidQuantity(line.quantity)) {
    return { ok: false, code: 'invalid_quantity' };
  }
  return withNote(placeLine(cart.lines, line, cart.lines.length), cart.note);
}

function editLine(
  cart: Cart,
  lineId: string,
  change: (line: OrderLine) => OrderLine | null,
): CartResult {
  const index = cart.lines.findIndex((line) => line.id === lineId);
  const line = cart.lines[index];
  if (!line) {
    return { ok: false, code: 'line_not_found' };
  }
  if (!isLineEditable(line)) {
    return { ok: false, code: 'line_locked' };
  }
  const changed = change(line);
  if (changed === null) {
    return { ok: true, cart: { ...cart, lines: cart.lines.filter((item) => item.id !== lineId) } };
  }
  if (!isValidQuantity(changed.quantity)) {
    return { ok: false, code: 'invalid_quantity' };
  }
  return withNote(placeLine(cart.lines, changed, index), cart.note);
}

/** Sets the quantity of a pending line (POS-03); 0 removes the line. */
export function setLineQuantity(cart: Cart, lineId: string, quantity: number): CartResult {
  if (quantity === 0) {
    return removeLine(cart, lineId);
  }
  if (!isValidQuantity(quantity)) {
    return { ok: false, code: 'invalid_quantity' };
  }
  return editLine(cart, lineId, (line) => ({ ...line, quantity }));
}

/** Sets the note of a pending line (POS-03). */
export function setLineNote(cart: Cart, lineId: string, note: string | null): CartResult {
  return editLine(cart, lineId, (line) => ({ ...line, note: normalizeNote(note) }));
}

/**
 * Replaces the options of a pending line (POS-04) with a line rebuilt from the dialog. The line
 * keeps its id, position and discount; if it now matches another pending line they merge.
 */
export function replaceLine(cart: Cart, lineId: string, rebuilt: OrderLine): CartResult {
  return editLine(cart, lineId, (line) => ({
    ...rebuilt,
    id: line.id,
    discount: line.discount,
    status: line.status,
  }));
}

/** Removes a line not yet sent to the kitchen (POS-20). Sent lines are voided instead (M3-03). */
export function removeLine(cart: Cart, lineId: string): CartResult {
  return editLine(cart, lineId, () => null);
}

/** Sets the order note (POS-03). */
export function setOrderNote(cart: Cart, note: string | null): Cart {
  return { ...cart, note: normalizeNote(note) };
}

/** Quantity of a product over the lines still counted, for the badge on its tile (12). */
export function getProductQuantity(cart: Cart, productId: string): number {
  return cart.lines
    .filter((line) => line.productId === productId && line.status !== 'voided')
    .reduce((total, line) => total + line.quantity, 0);
}
