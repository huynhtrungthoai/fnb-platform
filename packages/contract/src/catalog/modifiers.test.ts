import { describe, expect, it } from 'vitest';

import { checkModifierGroup, createModifierGroupSchema } from './modifiers.js';

const options = (defaults: boolean[]) => defaults.map((isDefault) => ({ isDefault }));

describe('checkModifierGroup', () => {
  it('accepts "required, pick 1" and "optional, up to 3"', () => {
    expect(
      checkModifierGroup({ minSelect: 1, maxSelect: 1, modifiers: options([true, false]) }),
    ).toEqual([]);
    expect(checkModifierGroup({ minSelect: 0, maxSelect: 3, modifiers: options([false]) })).toEqual(
      [],
    );
  });

  it('refuses a minimum that cannot be reached or is above the maximum', () => {
    expect(
      checkModifierGroup({ minSelect: 2, maxSelect: 1, modifiers: options([false, false]) }),
    ).toEqual([{ path: 'minSelect', rule: 'above_max' }]);
    expect(checkModifierGroup({ minSelect: 2, maxSelect: 2, modifiers: options([false]) })).toEqual(
      [{ path: 'minSelect', rule: 'above_options' }],
    );
  });

  it('refuses more options picked in advance than the maximum', () => {
    expect(
      checkModifierGroup({ minSelect: 0, maxSelect: 1, modifiers: options([true, true]) }),
    ).toEqual([{ path: 'modifiers', rule: 'too_many_defaults' }]);
  });
});

describe('createModifierGroupSchema', () => {
  it('fills defaults: optional, pick 1, no repeat, free options', () => {
    const parsed = createModifierGroupSchema.parse({
      name: { vi: 'Chọn sốt' },
      modifiers: [{ name: { vi: 'Sốt cay' } }],
    });
    expect(parsed).toMatchObject({ minSelect: 0, maxSelect: 1, maxRepeat: 1 });
    expect(parsed.modifiers[0]).toMatchObject({ priceDelta: 0, isDefault: false });
  });

  it('needs at least one option', () => {
    expect(createModifierGroupSchema.safeParse({ name: { vi: 'X' }, modifiers: [] }).success).toBe(
      false,
    );
  });
});
