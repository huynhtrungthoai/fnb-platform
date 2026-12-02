import type {
  NewOrderItemModifierRow,
  NewOrderItemRow,
  NewOrderSurchargeRow,
  OrderAggregate,
  OrderRow,
} from './orders.repository.js';
import type { Order, OrderLine, OrderSummary, Surcharge } from '@fnb/contract';
import type { OrderTotals } from '@fnb/pos-core';

const toBps = (percent: number): number => Math.round(percent * 100);
const toPercent = (bps: number): number => bps / 100;

/** The lines of a stored order in the shape the calculator takes. */
export function linesOf(aggregate: OrderAggregate): OrderLine[] {
  return aggregate.items.map((item) => ({
    id: item.id,
    productId: item.productId,
    variantId: item.variantId,
    name: item.name,
    variantName: item.variantName,
    unitPrice: item.unitPrice,
    modifiers: item.modifiers.map((modifier) => ({
      modifierId: modifier.modifierId,
      groupId: modifier.groupId,
      name: modifier.name,
      priceDelta: modifier.priceDelta,
      quantity: modifier.quantity,
    })),
    quantity: item.quantity,
    note: item.note,
    taxRatePercent: item.taxRateBps === null ? null : toPercent(item.taxRateBps),
    discount: item.discount,
    status: item.status,
  }));
}

/** The surcharges of a stored order in the shape the calculator takes. */
export function surchargesOf(aggregate: OrderAggregate): Surcharge[] {
  return aggregate.surcharges.map((row) => ({
    id: row.id,
    label: row.label,
    amount: row.amount,
    isTaxable: row.isTaxable,
  }));
}

/** Order columns that hold the calculator's result. */
export function totalsColumns(totals: OrderTotals) {
  return {
    itemsGross: totals.itemsGross,
    itemDiscount: totals.itemDiscount,
    subtotal: totals.subtotal,
    promotionDiscount: totals.promotionDiscount,
    orderDiscountAmount: totals.orderDiscount,
    serviceCharge: totals.serviceCharge,
    surchargeTotal: totals.surchargeTotal,
    taxTotal: totals.taxTotal,
    taxes: totals.taxes,
    computedTotal: totals.total,
    calcVersion: totals.calcVersion,
  };
}

/** Rows of the lines, their options and the surcharges of an order, money from `totals`. */
export function lineRows(input: {
  orderId: string;
  branchId: string;
  lines: readonly OrderLine[];
  totals: OrderTotals;
  discountReasons: ReadonlyMap<string, string | null>;
  surcharges: readonly Surcharge[];
}): {
  items: NewOrderItemRow[];
  modifiers: NewOrderItemModifierRow[];
  surcharges: NewOrderSurchargeRow[];
} {
  const lineTotals = new Map(input.totals.lines.map((line) => [line.lineId, line]));
  const items = input.lines.map((line, index): NewOrderItemRow => ({
    id: line.id,
    branchId: input.branchId,
    orderId: input.orderId,
    productId: line.productId,
    variantId: line.variantId,
    name: line.name,
    variantName: line.variantName,
    unitPrice: line.unitPrice,
    quantity: line.quantity,
    note: line.note,
    taxRateBps: line.taxRatePercent === null ? null : toBps(line.taxRatePercent),
    discount: line.discount,
    discountReason: line.discount ? (input.discountReasons.get(line.id) ?? null) : null,
    status: line.status,
    sortOrder: index,
    gross: lineTotals.get(line.id)?.gross ?? 0,
    itemDiscount: lineTotals.get(line.id)?.itemDiscount ?? 0,
    lineTotal: lineTotals.get(line.id)?.total ?? 0,
  }));
  const modifiers = input.lines.flatMap((line) =>
    line.modifiers.map((modifier, index): NewOrderItemModifierRow => ({
      branchId: input.branchId,
      orderItemId: line.id,
      modifierId: modifier.modifierId,
      groupId: modifier.groupId,
      name: modifier.name,
      priceDelta: modifier.priceDelta,
      quantity: modifier.quantity,
      sortOrder: index,
    })),
  );
  const surchargeTax = new Map(input.totals.surcharges.map((row) => [row.id, row.tax]));
  const surcharges = input.surcharges.map((surcharge, index): NewOrderSurchargeRow => ({
    id: surcharge.id,
    branchId: input.branchId,
    orderId: input.orderId,
    label: surcharge.label,
    amount: surcharge.amount,
    isTaxable: surcharge.isTaxable,
    tax: surchargeTax.get(surcharge.id) ?? 0,
    sortOrder: index,
  }));
  return { items, modifiers, surcharges };
}

const iso = (value: Date | null): string | null => value?.toISOString() ?? null;

/** An order row without its lines, for lists. */
export function toOrderSummary(row: OrderRow): OrderSummary {
  return {
    id: row.id,
    branchId: row.branchId,
    deviceId: row.deviceId,
    cashSessionId: row.cashSessionId,
    invoiceNumber: row.invoiceNumber,
    queueNumber: row.queueNumber,
    queuePrefix: row.queuePrefix,
    orderType: row.orderType,
    status: row.status,
    paymentStatus: row.paymentStatus,
    businessDate: row.businessDate,
    occurredAt: row.occurredAt.toISOString(),
    catalogVersion: row.catalogVersion,
    calcVersion: row.calcVersion,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    deliveryAddress: row.deliveryAddress,
    guestCount: row.guestCount,
    note: row.note,
    orderDiscount: row.orderDiscount,
    orderDiscountReason: row.orderDiscountReason,
    itemsGross: row.itemsGross,
    itemDiscount: row.itemDiscount,
    subtotal: row.subtotal,
    promotionDiscount: row.promotionDiscount,
    orderDiscountAmount: row.orderDiscountAmount,
    serviceCharge: row.serviceCharge,
    surchargeTotal: row.surchargeTotal,
    taxTotal: row.taxTotal,
    total: row.total,
    computedTotal: row.computedTotal,
    paidAmount: row.paidAmount,
    refundedAmount: row.refundedAmount,
    tipAmount: row.tipAmount,
    roundingAmount: row.roundingAmount,
    isOffline: row.isOffline,
    flags: row.flags,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    paidAt: iso(row.paidAt),
    voidedAt: iso(row.voidedAt),
    voidReason: row.voidReason,
  };
}

/** A stored order with everything on it. */
export function toOrder(aggregate: OrderAggregate): Order {
  const lines = linesOf(aggregate);
  return {
    ...toOrderSummary(aggregate.order),
    taxes: aggregate.order.taxes,
    lines: aggregate.items.map((item, index) => {
      const line = lines[index];
      return {
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        name: item.name,
        variantName: item.variantName,
        unitPrice: item.unitPrice,
        modifiers: line?.modifiers ?? [],
        quantity: item.quantity,
        note: item.note,
        taxRatePercent: line?.taxRatePercent ?? null,
        discount: item.discount,
        status: item.status,
        discountReason: item.discountReason,
        sortOrder: item.sortOrder,
        gross: item.gross,
        itemDiscount: item.itemDiscount,
        lineTotal: item.lineTotal,
        refundedQuantity: item.refundedQuantity,
        refundedAmount: item.refundedAmount,
        voidReason: item.voidReason,
      };
    }),
    surcharges: aggregate.surcharges.map((row) => ({
      id: row.id,
      label: row.label,
      amount: row.amount,
      isTaxable: row.isTaxable,
      tax: row.tax,
    })),
  };
}
