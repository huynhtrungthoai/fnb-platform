import { ORDER_LINE_MAX_QUANTITY, ORDER_NOTE_MAX_LENGTH, priceSchema } from '@fnb/contract';

import { getProductAvailability, isModifierAvailable } from './availability.js';
import { getProductGroups } from './menu.js';

import type { MenuIndex, MenuModifierGroup, MenuProduct } from './menu.js';
import type { OrderLine } from '@fnb/contract';

/** An option picked in the modifier dialog. */
export interface ModifierChoice {
  groupId: string;
  modifierId: string;
  /** 1 up to the group's `maxRepeat` (MENU-22). */
  quantity: number;
}

/** What the cashier picked for one product (POS-02, POS-03, POS-08). */
export interface ProductSelection {
  productId: string;
  /** Required when the product has variants; null otherwise. */
  variantId: string | null;
  modifiers: readonly ModifierChoice[];
  quantity: number;
  note: string | null;
  /** Price typed at sale; only for `open_price` products (POS-08). */
  openPrice?: number | null;
}

/** Why a selection cannot become an order line. */
export type SelectionIssueCode =
  | 'unknown_product'
  | 'product_sold_out'
  | 'variant_required'
  | 'unknown_variant'
  | 'price_missing'
  | 'open_price_required'
  | 'unexpected_open_price'
  | 'unknown_modifier'
  | 'duplicate_modifier'
  | 'modifier_sold_out'
  | 'invalid_modifier_quantity'
  | 'above_max_repeat'
  | 'below_min'
  | 'above_max'
  | 'invalid_quantity'
  | 'note_too_long';

/** One problem of a selection; `groupId` / `modifierId` point at the part of the dialog. */
export interface SelectionIssue {
  code: SelectionIssueCode;
  groupId?: string;
  modifierId?: string;
}

/** Trims a note; an empty note becomes null. */
export function normalizeNote(note: string | null | undefined): string | null {
  const trimmed = (note ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * True when tapping the product opens the dialog instead of adding it straight away (12, "Thêm
 * món vào đơn"): two variants or more, any modifier group, or a price typed at sale.
 */
export function requiresPicker(product: MenuProduct): boolean {
  return (
    (product.variants ?? []).length >= 2 ||
    (product.modifierGroupIds ?? []).length > 0 ||
    product.kind === 'open_price'
  );
}

function checkGroups(
  groups: readonly MenuModifierGroup[],
  choices: readonly ModifierChoice[],
  now: Date,
): SelectionIssue[] {
  const issues: SelectionIssue[] = [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();

  for (const choice of choices) {
    const group = groups.find((candidate) => candidate.id === choice.groupId);
    const modifier = group?.modifiers.find((candidate) => candidate.id === choice.modifierId);
    const ids = { groupId: choice.groupId, modifierId: choice.modifierId };
    if (!group || !modifier) {
      issues.push({ code: 'unknown_modifier', ...ids });
      continue;
    }
    const key = `${choice.groupId}:${choice.modifierId}`;
    if (seen.has(key)) {
      issues.push({ code: 'duplicate_modifier', ...ids });
      continue;
    }
    seen.add(key);
    counts.set(group.id, (counts.get(group.id) ?? 0) + 1);
    if (!Number.isSafeInteger(choice.quantity) || choice.quantity < 1) {
      issues.push({ code: 'invalid_modifier_quantity', ...ids });
    } else if (choice.quantity > group.maxRepeat) {
      issues.push({ code: 'above_max_repeat', ...ids });
    }
    if (!isModifierAvailable(modifier, now)) {
      issues.push({ code: 'modifier_sold_out', ...ids });
    }
  }

  // MENU-20: min and max count distinct options; repeats of one option are bounded by maxRepeat.
  for (const group of groups) {
    const count = counts.get(group.id) ?? 0;
    if (count < group.minSelect) {
      issues.push({ code: 'below_min', groupId: group.id });
    }
    if (count > group.maxSelect) {
      issues.push({ code: 'above_max', groupId: group.id });
    }
  }
  return issues;
}

function checkPrice(product: MenuProduct, selection: ProductSelection): SelectionIssue[] {
  const openPrice = selection.openPrice ?? null;
  if (product.kind === 'open_price') {
    return priceSchema.safeParse(openPrice).success ? [] : [{ code: 'open_price_required' }];
  }
  return openPrice === null ? [] : [{ code: 'unexpected_open_price' }];
}

function checkVariant(product: MenuProduct, variantId: string | null): SelectionIssue[] {
  const variants = product.variants ?? [];
  if (variants.length === 0) {
    if (variantId !== null) {
      return [{ code: 'unknown_variant' }];
    }
    return product.kind !== 'open_price' && product.price === null
      ? [{ code: 'price_missing' }]
      : [];
  }
  if (variantId === null) {
    return [{ code: 'variant_required' }];
  }
  return variants.some((variant) => variant.id === variantId) ? [] : [{ code: 'unknown_variant' }];
}

/**
 * Checks a selection against the snapshot at `now` (POS-02): the product sells, the variant
 * belongs to it, every group is between its minimum and maximum of distinct options, no option
 * is repeated more than `maxRepeat` or sold out, and quantity and note are within bounds.
 * An empty list means the selection can be added.
 */
export function checkSelection(
  menu: MenuIndex,
  selection: ProductSelection,
  now: Date,
): SelectionIssue[] {
  const product = menu.products.get(selection.productId);
  if (!product) {
    return [{ code: 'unknown_product' }];
  }
  const issues: SelectionIssue[] = [];
  if (getProductAvailability(menu, product, now).isSoldOut) {
    issues.push({ code: 'product_sold_out' });
  }
  issues.push(...checkVariant(product, selection.variantId));
  issues.push(...checkPrice(product, selection));
  issues.push(...checkGroups(getProductGroups(menu, product), selection.modifiers ?? [], now));
  const { quantity } = selection;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > ORDER_LINE_MAX_QUANTITY) {
    issues.push({ code: 'invalid_quantity' });
  }
  if ((normalizeNote(selection.note) ?? '').length > ORDER_NOTE_MAX_LENGTH) {
    issues.push({ code: 'note_too_long' });
  }
  return issues;
}

/** Result of turning a selection into an order line. */
export type BuildLineResult =
  { ok: true; line: OrderLine } | { ok: false; issues: SelectionIssue[] };

/**
 * Builds a pending order line from a valid selection, copying names and prices from the
 * snapshot (04, data rule 8). Options keep the product's group order, then the group's order.
 */
export function buildOrderLine(
  menu: MenuIndex,
  selection: ProductSelection,
  now: Date,
  lineId: string,
): BuildLineResult {
  const issues = checkSelection(menu, selection, now);
  const product = menu.products.get(selection.productId);
  if (issues.length > 0 || !product) {
    return { ok: false, issues };
  }
  const variant = (product.variants ?? []).find((item) => item.id === selection.variantId);
  const unitPrice =
    product.kind === 'open_price' ? selection.openPrice : (variant?.price ?? product.price);
  if (unitPrice === null || unitPrice === undefined) {
    return { ok: false, issues: [{ code: 'price_missing' }] };
  }

  const modifiers: OrderLine['modifiers'] = [];
  for (const group of getProductGroups(menu, product)) {
    for (const modifier of group.modifiers) {
      const choice = selection.modifiers.find(
        (item) => item.groupId === group.id && item.modifierId === modifier.id,
      );
      if (choice) {
        modifiers.push({
          modifierId: modifier.id,
          groupId: group.id,
          name: modifier.name,
          priceDelta: modifier.priceDelta,
          quantity: choice.quantity,
        });
      }
    }
  }

  return {
    ok: true,
    line: {
      id: lineId,
      productId: product.id,
      variantId: variant?.id ?? null,
      name: product.name,
      variantName: variant?.name ?? null,
      unitPrice,
      modifiers,
      quantity: selection.quantity,
      note: normalizeNote(selection.note),
      taxRatePercent: product.taxRatePercent,
      discount: null,
      status: 'pending',
    },
  };
}

/** The selection a line was built from, to reopen the dialog on it (POS-04). */
export function selectionFromLine(menu: MenuIndex, line: OrderLine): ProductSelection {
  const isOpenPrice = menu.products.get(line.productId)?.kind === 'open_price';
  return {
    productId: line.productId,
    variantId: line.variantId,
    modifiers: line.modifiers.map(({ groupId, modifierId, quantity }) => ({
      groupId,
      modifierId,
      quantity,
    })),
    quantity: line.quantity,
    note: line.note,
    openPrice: isOpenPrice ? line.unitPrice : null,
  };
}
