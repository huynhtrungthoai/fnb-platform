import { describe, expect, it } from 'vitest';

import { applyStockChange } from './stock-ledger.service.js';

/** Moving-average costing of one change (16 "Quy tắc nghiệp vụ", M6-04). */
describe('applyStockChange', () => {
  it('weighs a receipt with the stock on hand', () => {
    // 100 at 2,800 then 50 at 3,100: (280,000 + 155,000) / 150 = 2,900.
    expect(
      applyStockChange({ quantity: 100, avgCost: 2800 }, { quantity: 50, unitCost: 3100 }),
    ).toEqual({ unitCost: 3100, value: 155_000, quantityAfter: 150, avgCostAfter: 2900 });
  });

  it('takes a sale out at the average, which stays', () => {
    expect(applyStockChange({ quantity: 150, avgCost: 2900 }, { quantity: -2.5 })).toEqual({
      unitCost: 2900,
      value: -7250,
      quantityAfter: 147.5,
      avgCostAfter: 2900,
    });
  });

  it('lets the stock go below zero and restarts the average from the next receipt', () => {
    const below = applyStockChange({ quantity: 1, avgCost: 245 }, { quantity: -381 });
    expect(below).toMatchObject({ quantityAfter: -380, avgCostAfter: 245, value: -93_345 });
    // Never averaged with a negative stock: the new average is the receipt's cost.
    expect(
      applyStockChange({ quantity: -380, avgCost: 245 }, { quantity: 5000, unitCost: 250 }),
    ).toMatchObject({ quantityAfter: 4620, avgCostAfter: 250 });
    expect(
      applyStockChange({ quantity: 0, avgCost: 245 }, { quantity: 10, unitCost: 300 }),
    ).toMatchObject({ avgCostAfter: 300 });
  });

  it('takes a reversed receipt out at its own cost and works the average out again', () => {
    // 100 at 2,800 + 50 at 3,100 = 150 at 2,900; reversing the 50 brings back 2,800.
    expect(
      applyStockChange({ quantity: 150, avgCost: 2900 }, { quantity: -50, unitCost: 3100 }),
    ).toMatchObject({ quantityAfter: 100, avgCostAfter: 2800, value: -155_000 });
    // Nothing left: the average stays as it was.
    expect(
      applyStockChange({ quantity: 30, avgCost: 2900 }, { quantity: -50, unitCost: 3100 }),
    ).toMatchObject({ quantityAfter: -20, avgCostAfter: 2900 });
  });

  it('keeps three decimals of quantity and four of cost without drift', () => {
    let level = { quantity: 0, avgCost: 0 };
    for (let index = 0; index < 10; index += 1) {
      const change = applyStockChange(level, { quantity: 0.1, unitCost: 1 / 3 });
      level = { quantity: change.quantityAfter, avgCost: change.avgCostAfter };
    }
    expect(level).toEqual({ quantity: 1, avgCost: 0.3333 });
  });
});
