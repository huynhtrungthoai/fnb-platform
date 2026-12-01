import { describe, expect, it } from 'vitest';

import {
  EMPTY_DRAFT,
  draftCount,
  draftToUpdate,
  savedBranchMenu,
  setDraftValue,
} from './branch-price-draft';

const P1 = '01930000-0000-7000-8000-0000000000d1';
const V1 = '01930000-0000-7000-8000-0000000000a1';
const M1 = '01930000-0000-7000-8000-0000000000f1';

describe('branch price draft', () => {
  it('reads saved settings with the shared defaults', () => {
    const saved = savedBranchMenu({
      branchId: '01930000-0000-7000-8000-0000000000b1',
      products: [{ productId: P1, isEnabled: false, price: 39_000, soldOut: null }],
      variants: [{ variantId: V1, price: 50_000 }],
      modifiers: [],
    });
    expect(saved.productPrice(P1)).toBe(39_000);
    expect(saved.isEnabled(P1)).toBe(false);
    expect(saved.isEnabled('other')).toBe(true);
    expect(saved.variantPrice(V1)).toBe(50_000);
    expect(saved.modifierPrice(M1)).toBeNull();
  });

  it('counts edits, drops edits back to the saved value, and builds the patch', () => {
    let draft = setDraftValue(EMPTY_DRAFT, 'productPrices', P1, 41_000, 39_000);
    draft = setDraftValue(draft, 'productEnabled', P1, false, true);
    draft = setDraftValue(draft, 'variantPrices', V1, null, 50_000);
    draft = setDraftValue(draft, 'modifierPrices', M1, 12_000, null);
    expect(draftCount(draft)).toBe(3);
    draft = setDraftValue(draft, 'modifierPrices', M1, null, null);
    expect(draftCount(draft)).toBe(2);
    expect(draftToUpdate(draft)).toEqual({
      products: [{ productId: P1, price: 41_000, isEnabled: false }],
      variants: [{ variantId: V1, price: null }],
      modifiers: [],
    });
  });
});
