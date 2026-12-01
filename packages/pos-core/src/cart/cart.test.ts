import { describe, expect, it } from 'vitest';

import { IDS, MENU, NOW, id } from '../test/menu-fixture.js';
import {
  addLine,
  createCart,
  getProductQuantity,
  removeLine,
  replaceLine,
  setLineNote,
  setLineQuantity,
  setOrderNote,
  type Cart,
  type CartResult,
} from './cart.js';
import { buildOrderLine, type ProductSelection } from './selection.js';

import type { OrderLine } from '@fnb/contract';

function line(lineId: string, patch: Partial<ProductSelection> = {}): OrderLine {
  const result = buildOrderLine(
    MENU,
    {
      productId: IDS.hotdog,
      variantId: null,
      modifiers: [{ groupId: IDS.sauce, modifierId: IDS.sauceHot, quantity: 1 }],
      quantity: 1,
      note: null,
      ...patch,
    },
    NOW,
    lineId,
  );
  if (!result.ok) {
    throw new Error(JSON.stringify(result.issues));
  }
  return result.line;
}

function unwrap(result: CartResult): Cart {
  if (!result.ok) {
    throw new Error(result.code);
  }
  return result.cart;
}

describe('cart', () => {
  it('merges a line with the same configuration into the pending one', () => {
    let cart = unwrap(addLine(createCart(), line(id(1))));
    cart = unwrap(addLine(cart, line(id(2), { quantity: 2 })));
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ id: id(1), quantity: 3 });
  });

  it('keeps lines apart when options or note differ, or the first is already sent', () => {
    let cart = unwrap(addLine(createCart(), line(id(1))));
    cart = unwrap(addLine(cart, line(id(2), { note: 'không hành' })));
    cart = unwrap(
      addLine(
        cart,
        line(id(3), {
          modifiers: [{ groupId: IDS.sauce, modifierId: IDS.sauceSweet, quantity: 1 }],
        }),
      ),
    );
    expect(cart.lines.map((item) => item.id)).toEqual([id(1), id(2), id(3)]);

    const sent = {
      ...cart,
      lines: cart.lines.map((item) => ({ ...item, status: 'sent' as const })),
    };
    expect(unwrap(addLine(sent, line(id(4)))).lines).toHaveLength(4);
  });

  it('changes quantity and note of pending lines only', () => {
    let cart = unwrap(addLine(createCart(), line(id(1))));
    cart = unwrap(setLineQuantity(cart, id(1), 4));
    cart = unwrap(setLineNote(cart, id(1), '  ít sốt '));
    expect(cart.lines[0]).toMatchObject({ quantity: 4, note: 'ít sốt' });
    expect(setLineQuantity(cart, id(1), -1)).toEqual({ ok: false, code: 'invalid_quantity' });
    expect(setLineQuantity(cart, id(9), 1)).toEqual({ ok: false, code: 'line_not_found' });

    const sent = {
      ...cart,
      lines: cart.lines.map((item) => ({ ...item, status: 'sent' as const })),
    };
    expect(setLineQuantity(sent, id(1), 1)).toEqual({ ok: false, code: 'line_locked' });
    expect(removeLine(sent, id(1))).toEqual({ ok: false, code: 'line_locked' });
  });

  it('removes a line at quantity 0 and refuses merges past the maximum', () => {
    let cart = unwrap(addLine(createCart(), line(id(1), { quantity: 998 })));
    expect(addLine(cart, line(id(2), { quantity: 2 }))).toEqual({
      ok: false,
      code: 'invalid_quantity',
    });
    cart = unwrap(setLineQuantity(cart, id(1), 0));
    expect(cart.lines).toEqual([]);
  });

  it('replaces options of a pending line in place, keeping id and discount (POS-04)', () => {
    let cart = unwrap(addLine(createCart(), line(id(1))));
    cart = unwrap(addLine(cart, line(id(2), { note: 'giòn' })));
    cart = {
      ...cart,
      lines: cart.lines.map((item) =>
        item.id === id(1) ? { ...item, discount: { kind: 'amount' as const, amount: 5000 } } : item,
      ),
    };
    const rebuilt = line(id(99), {
      modifiers: [
        { groupId: IDS.sauce, modifierId: IDS.sauceSweet, quantity: 1 },
        { groupId: IDS.topping, modifierId: IDS.cheese, quantity: 1 },
      ],
    });
    cart = unwrap(replaceLine(cart, id(1), rebuilt));
    expect(cart.lines.map((item) => item.id)).toEqual([id(1), id(2)]);
    expect(cart.lines[0]?.modifiers).toHaveLength(2);
    expect(cart.lines[0]?.discount).toEqual({ kind: 'amount', amount: 5000 });
  });

  it('merges an edited line into an identical pending one', () => {
    let cart = unwrap(addLine(createCart(), line(id(1))));
    cart = unwrap(addLine(cart, line(id(2), { note: 'giòn' })));
    cart = unwrap(setLineNote(cart, id(2), null));
    expect(cart.lines).toEqual([expect.objectContaining({ id: id(1), quantity: 2 })]);
  });

  it('counts a product over its lines and keeps the order note', () => {
    let cart = unwrap(addLine(createCart(), line(id(1), { quantity: 2 })));
    cart = unwrap(addLine(cart, line(id(2), { note: 'giòn' })));
    cart = setOrderNote(cart, '  mang về  ');
    expect(getProductQuantity(cart, IDS.hotdog)).toBe(3);
    expect(getProductQuantity(cart, IDS.tea)).toBe(0);
    expect(cart.note).toBe('mang về');
    expect(setOrderNote(cart, '   ').note).toBeNull();
  });
});
