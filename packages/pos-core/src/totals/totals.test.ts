/**
 * Fixed pricing examples (12, "Kiểm chứng ở server"): the numbers below are worked out by hand.
 * A change that moves any of them changes what customers pay and needs a new CALC_VERSION.
 */
import { describe, expect, it } from 'vitest';

import { amount, makeLine, percent } from '../test/lines.js';
import { id } from '../test/menu-fixture.js';
import {
  CALC_VERSION,
  DEFAULT_PRICING_SETTINGS,
  calculateTotals,
  getLineRefundAmount,
  pricingSettingsFromBranch,
  type PricingSettings,
} from './totals.js';

const vat = (
  ratePercent: number,
  pricesIncludeTax: boolean,
  serviceChargePercent = 0,
): PricingSettings => ({
  serviceChargePercent,
  vat: { enabled: true, ratePercent, pricesIncludeTax },
});

describe('calculateTotals', () => {
  it('prices the receipt of the mockup: options, quantity and an order discount', () => {
    const totals = calculateTotals({
      lines: [
        makeLine(1, 45_000, 2, {
          modifiers: [
            {
              modifierId: id(1),
              groupId: id(2),
              name: { vi: 'Phô mai' },
              priceDelta: 10_000,
              quantity: 1,
            },
          ],
        }),
        makeLine(2, 69_000),
        makeLine(3, 29_000),
      ],
      orderDiscount: amount(10_000),
    });
    expect(totals).toMatchObject({
      calcVersion: CALC_VERSION,
      itemsGross: 208_000,
      subtotal: 208_000,
      orderDiscount: 10_000,
      serviceCharge: 0,
      taxes: [],
      taxTotal: 0,
      total: 198_000,
    });
    // 10 000 × 110/208 = 5 288.46, × 69/208 = 3 317.3, × 29/208 = 1 394.2; the spare dong
    // goes to the largest line.
    expect(totals.lines.map((line) => line.orderDiscountShare)).toEqual([5289, 3317, 1394]);
    expect(totals.lines.map((line) => line.total)).toEqual([104_711, 65_683, 27_606]);
  });

  it('applies line discounts before the subtotal, rounding percentages half up', () => {
    const totals = calculateTotals({
      lines: [
        makeLine(1, 33_333, 1, { discount: percent(15) }),
        makeLine(2, 10_000, 2, { discount: amount(50_000) }),
      ],
    });
    // 15 % of 33 333 = 4 999.95 → 5 000; an amount larger than the line stops at the line.
    expect(totals.lines.map((line) => [line.itemDiscount, line.net])).toEqual([
      [5_000, 28_333],
      [20_000, 0],
    ]);
    expect(totals.subtotal).toBe(28_333);
    expect(totals.total).toBe(28_333);
  });

  it('takes the promotion first, then the order percentage on what is left', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 60_000), makeLine(2, 40_000)],
      promotionDiscount: 3_000,
      orderDiscount: percent(10),
    });
    expect(totals).toMatchObject({ promotionDiscount: 3_000, orderDiscount: 9_700, total: 87_300 });
    expect(totals.lines.map((line) => [line.promotionShare, line.orderDiscountShare])).toEqual([
      [1_800, 5_820],
      [1_200, 3_880],
    ]);
  });

  it('adds the service charge and takes VAT out of prices that include it', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 100_000), makeLine(2, 50_000)],
      settings: vat(8, true, 5),
    });
    expect(totals.serviceCharge).toBe(7_500);
    expect(totals.lines.map((line) => [line.serviceCharge, line.tax])).toEqual([
      [5_000, 7_407 + 370],
      [2_500, 3_704 + 185],
    ]);
    expect(totals.taxes).toEqual([{ ratePercent: 8, taxableAmount: 157_500, amount: 11_666 }]);
    expect(totals.total).toBe(157_500);
  });

  it('adds VAT on top of prices without tax, surcharges included when taxable', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 100_000)],
      surcharges: [
        { id: id(1), label: 'Phí giao', amount: 20_000, isTaxable: true },
        { id: id(2), label: 'Phí hộp', amount: 5_000, isTaxable: false },
      ],
      settings: vat(10, false),
    });
    expect(totals.surcharges).toEqual([
      { id: id(1), amount: 20_000, tax: 2_000 },
      { id: id(2), amount: 5_000, tax: 0 },
    ]);
    expect(totals.taxes).toEqual([{ ratePercent: 10, taxableAmount: 120_000, amount: 12_000 }]);
    expect(totals.total).toBe(137_000);
  });

  it('groups VAT by rate, a product rate overriding the branch rate', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 54_000, 1, { taxRatePercent: 8 }), makeLine(2, 110_000)],
      settings: vat(10, true),
    });
    expect(totals.taxes).toEqual([
      { ratePercent: 8, taxableAmount: 54_000, amount: 4_000 },
      { ratePercent: 10, taxableAmount: 110_000, amount: 10_000 },
    ]);
    expect(totals.total).toBe(164_000);
  });

  it('computes no VAT while it is off, even for a product with its own rate (D-28)', () => {
    const totals = calculateTotals({ lines: [makeLine(1, 29_000, 1, { taxRatePercent: 8 })] });
    expect(totals.taxTotal).toBe(0);
    expect(totals.lines[0]?.taxRatePercent).toBe(0);
  });

  it('leaves voided lines out and handles an empty cart', () => {
    expect(calculateTotals({ lines: [makeLine(1, 10_000, 1, { status: 'voided' })] })).toEqual({
      calcVersion: CALC_VERSION,
      lines: [],
      itemsGross: 0,
      itemDiscount: 0,
      subtotal: 0,
      promotionDiscount: 0,
      orderDiscount: 0,
      serviceCharge: 0,
      surcharges: [],
      surchargeTotal: 0,
      taxes: [],
      taxTotal: 0,
      total: 0,
    });
  });

  it('never discounts below zero', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 30_000)],
      promotionDiscount: 50_000,
      orderDiscount: amount(10_000),
    });
    expect(totals).toMatchObject({ promotionDiscount: 30_000, orderDiscount: 0, total: 0 });
  });
});

describe('pricingSettingsFromBranch', () => {
  it('keeps VAT off and prices tax-inclusive unless told otherwise', () => {
    expect(pricingSettingsFromBranch({ serviceChargePercent: 0, taxRatePercent: 0 })).toEqual(
      DEFAULT_PRICING_SETTINGS,
    );
    expect(
      pricingSettingsFromBranch(
        { serviceChargePercent: 5, taxRatePercent: 8 },
        { vatEnabled: true, applyServiceCharge: false },
      ),
    ).toEqual(vat(8, true, 0));
  });
});

describe('getLineRefundAmount', () => {
  it('refunds part of a line so that every part adds up to the line total', () => {
    const line = { total: 100_000 };
    expect(getLineRefundAmount(line, 3, 0, 1)).toBe(33_333);
    expect(getLineRefundAmount(line, 3, 1, 1)).toBe(33_333);
    expect(getLineRefundAmount(line, 3, 2, 1)).toBe(33_334);
    expect(getLineRefundAmount(line, 3, 0, 3)).toBe(100_000);
    expect(() => getLineRefundAmount(line, 3, 2, 2)).toThrow(RangeError);
  });
});
