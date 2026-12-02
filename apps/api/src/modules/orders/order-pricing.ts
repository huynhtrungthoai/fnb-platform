import { buildOrderLine, calculateTotals, selectionFromLine } from '@fnb/pos-core';

import type { Discount, OrderLine, Surcharge } from '@fnb/contract';
import type { MenuIndex, OrderTotals, PricingSettings, SelectionIssueCode } from '@fnb/pos-core';

/** A line of the cart that does not match the menu. */
export interface LineIssue {
  lineIndex: number;
  lineId: string;
  code: SelectionIssueCode | 'price_changed';
}

/** The cart as the server will store it, and what it found on the way. */
export interface PricedDraft {
  lines: OrderLine[];
  totals: OrderTotals;
  /** Lines that could not be rebuilt from the menu (unknown, sold out, missing price…). */
  invalid: LineIssue[];
  /** Lines rebuilt fine whose price or names differ from what the device sent. */
  changed: LineIssue[];
}

/** What a line keeps from its stored version when the cart is replaced. */
export interface KeptLine {
  discount: Discount | null;
}

/** Sold-out marks do not stop a line that was already on the order: it was sold before. */
const SOLD_OUT_CODES = new Set<SelectionIssueCode>(['product_sold_out', 'modifier_sold_out']);

function sameMoney(a: OrderLine, b: OrderLine): boolean {
  if (a.unitPrice !== b.unitPrice || a.modifiers.length !== b.modifiers.length) {
    return false;
  }
  return a.modifiers.every((modifier, index) => {
    const other = b.modifiers[index];
    return (
      other?.modifierId === modifier.modifierId &&
      other.priceDelta === modifier.priceDelta &&
      other.quantity === modifier.quantity
    );
  });
}

/**
 * Rebuilds every line from the branch menu with `@fnb/pos-core` and computes the totals (12,
 * "Kiểm chứng ở server").
 *  - `trustClient: false` (online): a line that rebuilds is replaced by the server's version, so
 *    names and prices come from the menu, never from the device.
 *  - `trustClient: true` (offline): the device's line is kept as sold (the bill is printed);
 *    differences are only reported.
 * Discounts come from `kept` (lines already on the order); a new line starts without one.
 */
export function priceDraft(input: {
  menu: MenuIndex;
  lines: readonly OrderLine[];
  kept: ReadonlyMap<string, KeptLine>;
  orderDiscount: Discount | null;
  surcharges: readonly Surcharge[];
  settings: PricingSettings;
  now: Date;
  trustClient: boolean;
}): PricedDraft {
  const invalid: LineIssue[] = [];
  const changed: LineIssue[] = [];
  const lines = input.lines.map((sent, lineIndex): OrderLine => {
    const kept = input.kept.get(sent.id);
    const discount = kept?.discount ?? null;
    const built = buildOrderLine(
      input.menu,
      selectionFromLine(input.menu, sent),
      input.now,
      sent.id,
    );
    if (!built.ok) {
      const issues = built.issues.filter(
        (issue) => !(kept !== undefined && SOLD_OUT_CODES.has(issue.code)),
      );
      if (issues.length > 0) {
        for (const issue of issues) {
          invalid.push({ lineIndex, lineId: sent.id, code: issue.code });
        }
        return { ...sent, discount, status: 'pending' };
      }
    }
    const server = built.ok ? built.line : null;
    if (server && !sameMoney(server, sent)) {
      changed.push({ lineIndex, lineId: sent.id, code: 'price_changed' });
    }
    const line = input.trustClient || !server ? sent : server;
    return { ...line, discount, status: 'pending' };
  });
  const totals = calculateTotals({
    lines,
    orderDiscount: input.orderDiscount,
    surcharges: input.surcharges,
    settings: input.settings,
  });
  return { lines, totals, invalid, changed };
}
