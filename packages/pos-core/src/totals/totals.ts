import { multiplyVnd, percentOfVnd, sumVnd } from '@fnb/utils';

import { allocateProportionally } from './allocate.js';
import { computeTax } from './tax.js';

import type { BranchSettings, Discount, OrderLine, Surcharge } from '@fnb/contract';

/**
 * Version of the pricing rules. Every order command carries it (`calcVersion`, 04 and 12) so the
 * server recomputes with the same rules; bump it whenever a change can alter a total.
 */
export const CALC_VERSION = 1;

/** VAT switch and rate (POS-13). */
export interface VatSettings {
  /** Off by default: the shop is a household business and prices include tax (D-28). */
  enabled: boolean;
  /** Branch rate, used by lines without their own rate, the service charge and surcharges. */
  ratePercent: number;
  /** True: tax is taken out of the price; false: tax is added on top. */
  pricesIncludeTax: boolean;
}

/** What the calculator needs from the branch and the order type. */
export interface PricingSettings {
  /**
   * Service charge already resolved for the order type (POS-12); 0 when the order type does not
   * pay it. Whether the shop charges one is still open (O-05), so the default is 0.
   */
  serviceChargePercent: number;
  vat: VatSettings;
}

/** No service charge, VAT off, prices include tax (D-28). */
export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  serviceChargePercent: 0,
  vat: { enabled: false, ratePercent: 0, pricesIncludeTax: true },
};

/** Options that have no branch setting yet; each one defaults to the current rule. */
export interface PricingOptions {
  /** Default false (D-28). */
  vatEnabled?: boolean;
  /** Default true (D-28). */
  pricesIncludeTax?: boolean;
  /** False when the order type does not pay the service charge (POS-12). Default true. */
  applyServiceCharge?: boolean;
}

/** Pricing settings from the branch settings (CORE-02). */
export function pricingSettingsFromBranch(
  branch: Pick<BranchSettings, 'serviceChargePercent' | 'taxRatePercent'>,
  options: PricingOptions = {},
): PricingSettings {
  return {
    serviceChargePercent:
      (options.applyServiceCharge ?? true) ? (branch.serviceChargePercent ?? 0) : 0,
    vat: {
      enabled: options.vatEnabled ?? false,
      ratePercent: branch.taxRatePercent ?? 0,
      pricesIncludeTax: options.pricesIncludeTax ?? true,
    },
  };
}

/** Everything the order total depends on. */
export interface TotalsInput {
  lines: readonly OrderLine[];
  /** POS-11. */
  orderDiscount?: Discount | null;
  /** Automatic promotions, vouchers and points (phase 3); 0 until then (step 4). */
  promotionDiscount?: number;
  surcharges?: readonly Surcharge[];
  settings?: PricingSettings;
}

/** The money of one line, in the order of the steps. */
export interface LineTotals {
  lineId: string;
  /** Step 1: (unit price + options) × quantity. */
  gross: number;
  /** Step 2. */
  itemDiscount: number;
  /** Gross minus the line discount. */
  net: number;
  /** Share of step 4 and step 5. */
  promotionShare: number;
  orderDiscountShare: number;
  /** What the line sells for after every discount. */
  afterDiscount: number;
  /** Share of the service charge (step 6). */
  serviceCharge: number;
  /** Rate used for the line, 0 when VAT is off. */
  taxRatePercent: number;
  /** VAT of the line and of its service charge share (step 7). */
  tax: number;
  /** What the customer pays for the line; the base of a refund (POS-23). */
  total: number;
}

/** VAT of one rate (12: "VAT của đơn là tổng theo từng thuế suất"). */
export interface TaxBreakdown {
  ratePercent: number;
  /** Amount the tax was computed on. */
  taxableAmount: number;
  amount: number;
}

/** A surcharge with its VAT. */
export interface SurchargeTotals {
  id: string;
  amount: number;
  tax: number;
}

/** Totals of an order. Every amount is a whole VND. */
export interface OrderTotals {
  calcVersion: number;
  lines: LineTotals[];
  itemsGross: number;
  itemDiscount: number;
  /** Step 3: sum of the lines after their own discounts. */
  subtotal: number;
  promotionDiscount: number;
  orderDiscount: number;
  serviceCharge: number;
  surcharges: SurchargeTotals[];
  surchargeTotal: number;
  taxes: TaxBreakdown[];
  taxTotal: number;
  /** Total due before cash rounding (step 9 is applied at payment: `roundCashAmount`). */
  total: number;
}

/** Amount of a discount on `base`, never more than `base`. */
export function discountAmount(discount: Discount | null | undefined, base: number): number {
  if (!discount || base <= 0) {
    return 0;
  }
  const amount =
    discount.kind === 'percent' ? percentOfVnd(base, discount.percent) : discount.amount;
  return Math.min(Math.max(amount, 0), base);
}

/** Step 1: (unit price + options) × quantity. */
export function lineGross(line: OrderLine): number {
  const options = line.modifiers.map((modifier) =>
    multiplyVnd(modifier.priceDelta, modifier.quantity),
  );
  return multiplyVnd(sumVnd([line.unitPrice, ...options]), line.quantity);
}

function addTax(breakdown: Map<number, TaxBreakdown>, rate: number, base: number, tax: number) {
  if (rate <= 0 || base <= 0) {
    return;
  }
  const entry = breakdown.get(rate) ?? { ratePercent: rate, taxableAmount: 0, amount: 0 };
  breakdown.set(rate, {
    ratePercent: rate,
    taxableAmount: entry.taxableAmount + base,
    amount: entry.amount + tax,
  });
}

/**
 * Computes an order's totals in the fixed order of 12 ("Quy tắc tính tiền"). Voided lines are
 * left out. Discounts on the order are spread over the lines; so is the service charge, so that
 * each line knows what it cost the customer.
 */
export function calculateTotals(input: TotalsInput): OrderTotals {
  const settings = input.settings ?? DEFAULT_PRICING_SETTINGS;
  const { vat } = settings;
  const lines = input.lines.filter((line) => line.status !== 'voided');

  const gross = lines.map(lineGross);
  const itemDiscounts = lines.map((line, index) =>
    discountAmount(line.discount, gross[index] ?? 0),
  );
  const nets = gross.map((amount, index) => amount - (itemDiscounts[index] ?? 0));
  const subtotal = sumVnd(nets);

  const promotionDiscount = Math.min(Math.max(input.promotionDiscount ?? 0, 0), subtotal);
  const promotionShares = allocateProportionally(promotionDiscount, nets);
  const afterPromotion = nets.map((net, index) => net - (promotionShares[index] ?? 0));

  const orderDiscount = discountAmount(input.orderDiscount, subtotal - promotionDiscount);
  const orderShares = allocateProportionally(orderDiscount, afterPromotion);
  const afterDiscount = afterPromotion.map((amount, index) => amount - (orderShares[index] ?? 0));

  const serviceCharge = percentOfVnd(sumVnd(afterDiscount), settings.serviceChargePercent);
  const serviceShares = allocateProportionally(serviceCharge, afterDiscount);

  const breakdown = new Map<number, TaxBreakdown>();
  const branchRate = vat.enabled ? vat.ratePercent : 0;
  const lineTotals = lines.map((line, index): LineTotals => {
    const base = afterDiscount[index] ?? 0;
    const service = serviceShares[index] ?? 0;
    const rate = vat.enabled ? (line.taxRatePercent ?? vat.ratePercent) : 0;
    const itemTax = computeTax(base, rate, vat.pricesIncludeTax);
    // 12: the service charge bears VAT at the branch rate.
    const serviceTax = computeTax(service, branchRate, vat.pricesIncludeTax);
    addTax(breakdown, rate, base, itemTax);
    addTax(breakdown, branchRate, service, serviceTax);
    const tax = itemTax + serviceTax;
    return {
      lineId: line.id,
      gross: gross[index] ?? 0,
      itemDiscount: itemDiscounts[index] ?? 0,
      net: nets[index] ?? 0,
      promotionShare: promotionShares[index] ?? 0,
      orderDiscountShare: orderShares[index] ?? 0,
      afterDiscount: base,
      serviceCharge: service,
      taxRatePercent: rate,
      tax,
      total: base + service + (vat.pricesIncludeTax ? 0 : tax),
    };
  });

  const surcharges = (input.surcharges ?? []).map((surcharge): SurchargeTotals => {
    const tax = surcharge.isTaxable
      ? computeTax(surcharge.amount, branchRate, vat.pricesIncludeTax)
      : 0;
    if (surcharge.isTaxable) {
      addTax(breakdown, branchRate, surcharge.amount, tax);
    }
    return { id: surcharge.id, amount: surcharge.amount, tax };
  });
  const surchargeTotal = sumVnd(surcharges.map((surcharge) => surcharge.amount));
  const taxes = [...breakdown.values()].sort((a, b) => a.ratePercent - b.ratePercent);
  const taxTotal = sumVnd(taxes.map((entry) => entry.amount));

  return {
    calcVersion: CALC_VERSION,
    lines: lineTotals,
    itemsGross: sumVnd(gross),
    itemDiscount: sumVnd(itemDiscounts),
    subtotal,
    promotionDiscount,
    orderDiscount,
    serviceCharge,
    surcharges,
    surchargeTotal,
    taxes,
    taxTotal,
    total:
      sumVnd(lineTotals.map((line) => line.total)) +
      surchargeTotal +
      (vat.pricesIncludeTax ? 0 : sumVnd(surcharges.map((surcharge) => surcharge.tax))),
  };
}

/**
 * Refund of part of a line (12, "Hoàn một phần"): the line's total spread over its quantity,
 * rounded down. Successive partial refunds add up exactly to the line total; cash rounding is
 * never refunded.
 */
export function getLineRefundAmount(
  line: Pick<LineTotals, 'total'>,
  quantity: number,
  alreadyRefunded: number,
  refundQuantity: number,
): number {
  if (
    !Number.isSafeInteger(quantity) ||
    !Number.isSafeInteger(alreadyRefunded) ||
    !Number.isSafeInteger(refundQuantity) ||
    quantity < 1 ||
    alreadyRefunded < 0 ||
    refundQuantity < 0 ||
    alreadyRefunded + refundQuantity > quantity
  ) {
    throw new RangeError('refund quantity out of range');
  }
  const upTo = (count: number) => Math.floor((line.total * count) / quantity);
  return upTo(alreadyRefunded + refundQuantity) - upTo(alreadyRefunded);
}
