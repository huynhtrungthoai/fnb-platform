import { describe, expect, it } from 'vitest';

import { businessDateDaysAgo, fromDateTimeInput, toDateTimeInput } from './date-input';

describe('date inputs on the shop clock', () => {
  it('round-trips a datetime-local value in Asia/Ho_Chi_Minh', () => {
    expect(toDateTimeInput('2026-12-05T02:40:00.000Z')).toBe('2026-12-05T09:40');
    expect(fromDateTimeInput('2026-12-05T09:40')).toBe('2026-12-05T02:40:00.000Z');
    expect(fromDateTimeInput('nope')).toBeNull();
  });

  it('counts business days back', () => {
    expect(businessDateDaysAgo(29, new Date('2026-12-05T05:00:00.000Z'))).toBe('2026-11-06');
  });
});
