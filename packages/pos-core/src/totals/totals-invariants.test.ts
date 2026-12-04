/**
 * Properties that must hold for any cart: checked on 500 seeded random carts, so a failure
 * prints a reproducible case.
 */
import { describe, expect, it } from 'vitest';

import { amount, makeLine, percent } from '../test/lines.js';
import { id } from '../test/menu-fixture.js';
import { randomInt, seededRandom } from '../test/random.js';
import { roundCashAmount } from './rounding.js';
import { calculateTotals, getLineRefundAmount, type TotalsInput } from './totals.js';

import type { Discount, OrderLine } from '@fnb/contract';

function randomDiscount(random: () => number): Discount | null {
  const pick = random();
  if (pick < 0.5) {
    return null;
  }
  return pick < 0.75
    ? percent(randomInt(random, 0, 10_000) / 100)
    : amount(randomInt(random, 0, 200) * 500);
}

function randomInput(seed: number): TotalsInput {
  const random = seededRandom(seed);
  const lines: OrderLine[] = Array.from({ length: randomInt(random, 0, 8) }, (_, index) =>
    makeLine(
      index,
      randomInt(random, 0, 400) * 500 + randomInt(random, 0, 9),
      randomInt(random, 1, 12),
      {
        modifiers: Array.from({ length: randomInt(random, 0, 3) }, (__, n) => ({
          modifierId: id(500 + n),
          groupId: id(600),
          name: { vi: `Tuỳ chọn ${n}` },
          priceDelta: randomInt(random, 0, 30) * 1_000,
          quantity: randomInt(random, 1, 3),
        })),
        discount: randomDiscount(random),
        taxRatePercent: random() < 0.3 ? 8 : null,
        status: random() < 0.1 ? 'voided' : 'pending',
      },
    ),
  );
  return {
    lines,
    orderDiscount: randomDiscount(random),
    promotionDiscount: random() < 0.3 ? randomInt(random, 0, 50_000) : 0,
    surcharges:
      random() < 0.3
        ? [
            {
              id: id(700),
              label: 'Phí giao',
              amount: randomInt(random, 0, 40) * 1_000,
              isTaxable: random() < 0.5,
            },
          ]
        : [],
    settings: {
      serviceChargePercent: random() < 0.5 ? 0 : randomInt(random, 0, 1_500) / 100,
      vat: {
        enabled: random() < 0.5,
        ratePercent: [0, 5, 8, 10][randomInt(random, 0, 3)] ?? 0,
        pricesIncludeTax: random() < 0.5,
      },
    },
  };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe('calculateTotals on random carts', () => {
  it('keeps every amount a non-negative integer and every part adding up', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const input = randomInput(seed);
      const totals = calculateTotals(input);
      const context = `seed ${seed}`;
      const isExclusive = !(input.settings?.vat.pricesIncludeTax ?? true);

      for (const line of totals.lines) {
        for (const value of Object.values(line)) {
          if (typeof value === 'number') {
            expect(Number.isSafeInteger(value) || value === line.taxRatePercent, context).toBe(
              true,
            );
            expect(value, context).toBeGreaterThanOrEqual(0);
          }
        }
        expect(line.net, context).toBe(line.gross - line.itemDiscount);
        expect(line.afterDiscount, context).toBe(
          line.net - line.promotionShare - line.orderDiscountShare,
        );
        expect(line.total, context).toBe(
          line.afterDiscount + line.serviceCharge + (isExclusive ? line.tax : 0),
        );
      }
      expect(totals.lines.length, context).toBe(
        input.lines.filter((line) => line.status !== 'voided').length,
      );
      expect(sum(totals.lines.map((line) => line.promotionShare)), context).toBe(
        totals.promotionDiscount,
      );
      expect(sum(totals.lines.map((line) => line.orderDiscountShare)), context).toBe(
        totals.orderDiscount,
      );
      expect(sum(totals.lines.map((line) => line.serviceCharge)), context).toBe(
        totals.serviceCharge,
      );
      expect(totals.subtotal, context).toBe(totals.itemsGross - totals.itemDiscount);
      expect(sum(totals.taxes.map((tax) => tax.amount)), context).toBe(totals.taxTotal);
      const surchargeTax = sum(totals.surcharges.map((surcharge) => surcharge.tax));
      expect(totals.total, context).toBe(
        totals.subtotal -
          totals.promotionDiscount -
          totals.orderDiscount +
          totals.serviceCharge +
          totals.surchargeTotal +
          (isExclusive ? totals.taxTotal : 0),
      );
      expect(
        sum(totals.lines.map((line) => line.total)) +
          totals.surchargeTotal +
          (isExclusive ? surchargeTax : 0),
        context,
      ).toBe(totals.total);
      if (!(input.settings?.vat.enabled ?? false)) {
        expect(totals.taxTotal, context).toBe(0);
      }
    }
  }, 30_000); // 500 random carts: a busy machine (the full `pnpm verify`) needs more than 5 s.

  it('is deterministic and does not change its input', () => {
    const input = randomInput(42);
    const copy = JSON.parse(JSON.stringify(input)) as unknown;
    expect(calculateTotals(input)).toEqual(calculateTotals(input));
    expect(input).toEqual(copy);
  });

  it('refunds every line exactly, whatever the steps', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = seededRandom(seed);
      const quantity = randomInt(random, 1, 20);
      const line = { total: randomInt(random, 0, 5_000_000) };
      let refunded = 0;
      let money = 0;
      while (refunded < quantity) {
        const step = randomInt(random, 1, quantity - refunded);
        money += getLineRefundAmount(line, quantity, refunded, step);
        refunded += step;
      }
      expect(money, `seed ${seed}`).toBe(line.total);
    }
  });

  it('rounds cash to a multiple of the step, never further than one step', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = seededRandom(seed);
      const value = randomInt(random, 0, 10_000_000);
      const step = [1, 100, 500, 1_000, 5_000][randomInt(random, 0, 4)] ?? 1;
      for (const mode of ['nearest', 'down', 'up'] as const) {
        const rounded = roundCashAmount(value, { step, mode });
        expect(rounded.amount % step).toBe(0);
        expect(rounded.amount - value).toBe(rounded.roundingAmount);
        expect(Math.abs(rounded.roundingAmount)).toBeLessThan(step === 1 ? 1 : step);
        if (mode === 'nearest') {
          expect(Math.abs(rounded.roundingAmount) * 2).toBeLessThanOrEqual(step);
        }
      }
    }
  });
});

describe('calculateTotals edge cases', () => {
  it('gives a 100 % order discount fully and leaves the service charge at 0', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 33_333, 3), makeLine(2, 1)],
      orderDiscount: percent(100),
      settings: {
        serviceChargePercent: 10,
        vat: { enabled: true, ratePercent: 8, pricesIncludeTax: false },
      },
    });
    expect(totals).toMatchObject({
      orderDiscount: 100_000,
      serviceCharge: 0,
      taxTotal: 0,
      total: 0,
    });
  });

  it('spreads a discount over equal lines one dong at a time, earlier lines first', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 10_000), makeLine(2, 10_000), makeLine(3, 10_000)],
      orderDiscount: amount(10_000),
    });
    expect(totals.lines.map((line) => line.orderDiscountShare)).toEqual([3_334, 3_333, 3_333]);
  });

  it('prices options repeated several times and free options', () => {
    const totals = calculateTotals({
      lines: [
        makeLine(1, 45_000, 3, {
          modifiers: [
            {
              modifierId: id(1),
              groupId: id(9),
              name: { vi: 'Phô mai' },
              priceDelta: 10_000,
              quantity: 2,
            },
            { modifierId: id(2), groupId: id(9), name: { vi: 'Sốt' }, priceDelta: 0, quantity: 1 },
          ],
        }),
      ],
    });
    expect(totals.lines[0]?.gross).toBe(195_000);
  });

  it('refuses fractional money instead of guessing', () => {
    expect(() => calculateTotals({ lines: [makeLine(1, 10_000.5)] })).toThrow(RangeError);
  });

  it('handles a zero-price line next to a discounted one', () => {
    const totals = calculateTotals({
      lines: [makeLine(1, 0), makeLine(2, 50_000)],
      orderDiscount: amount(1_000),
    });
    expect(totals.lines.map((line) => line.orderDiscountShare)).toEqual([0, 1_000]);
  });
});
