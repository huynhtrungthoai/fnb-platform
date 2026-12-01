import { describe, expect, it } from 'vitest';

import { searchText } from './search-text';

describe('searchText', () => {
  it('drops accents and case, and reads đ as d', () => {
    expect(searchText('  Đồ uống Đá ')).toBe('do uong da');
    expect(searchText('Thêm topping').includes(searchText('them TOP'))).toBe(true);
  });
});
