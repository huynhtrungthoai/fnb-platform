import { describe, expect, it } from 'vitest';

import { createI18n } from '@fnb/i18n';

import { toDiscordContent } from './notification-channels.js';
import {
  LOW_STOCK_LISTED,
  NOTIFICATION_KINDS,
  renderNotification,
} from './notification-messages.js';

import type { NotificationKind } from './notification-messages.js';

const branch = { code: 'Q1', name: 'Chi nhánh Quận 1' };

/** One example of every kind, as the services store them. */
const EXAMPLES: Record<NotificationKind, unknown> = {
  daily_report: {
    branch,
    businessDate: '2026-12-05',
    orderCount: 3,
    averageOrder: 50_000,
    gross: 160_000,
    discount: 10_000,
    refund: 0,
    net: 150_000,
    payments: [
      { method: 'cash', amount: 100_000, refund: 0 },
      { method: 'qr', amount: 50_000, refund: 5_000 },
    ],
    voided: 45_000,
    voidedAfterKitchen: 0,
    sessions: [{ code: 'CA-Q1-0001', cashier: 'An', difference: -5_000 }],
    cashDifference: -5_000,
    openSessionCount: 1,
    flaggedCount: 2,
    lowStock: Array.from({ length: LOW_STOCK_LISTED }, (_, index) => ({
      name: { vi: `Sữa ${String(index)}`, en: `Milk ${String(index)}` },
      status: 'low',
    })),
    lowStockCount: LOW_STOCK_LISTED + 2,
  },
  cash_difference: {
    branch,
    sessionCode: 'CA-Q1-0001',
    cashier: 'An',
    businessDate: '2026-12-05',
    expected: 545_000,
    counted: 540_000,
    difference: -5_000,
    note: null,
  },
  account_locked: {
    username: 'an',
    fullName: 'An',
    attempts: 5,
    lockedUntil: '2026-12-05T03:30:00.000Z',
    timeZone: 'Asia/Ho_Chi_Minh',
  },
  sync_flagged: { branch, deviceCode: 'Q1-P01', codes: [{ code: 'SYNC_CLOCK_SKEW', count: 2 }] },
  job_failed: { queue: 'inventory', jobName: 'deduct-sale', jobId: '7', attempts: 5, reason: 'x' },
  refund_flagged: {
    branch,
    code: 'HT-Q1-0001',
    invoiceNumber: 'Q1-P01-0001',
    amount: 45_000,
    flags: ['REFUND_EXCEEDS_PAID'],
  },
  test: { branch: null },
};

describe('renderNotification', () => {
  for (const locale of ['vi', 'en'] as const) {
    it(`writes every kind in ${locale} with no missing key`, () => {
      const i18n = createI18n({ locale });
      for (const kind of NOTIFICATION_KINDS) {
        const message = renderNotification(kind, EXAMPLES[kind], i18n, locale);
        const content = toDiscordContent(message);
        expect(content, kind).not.toMatch(/(notifications|reports|errors|inventory):/);
        expect(message.title.length, kind).toBeGreaterThan(0);
      }
    });
  }

  it('names ten low ingredients and counts the rest', () => {
    const message = renderNotification('daily_report', EXAMPLES.daily_report, createI18n(), 'vi');
    expect(message.lines).toContain('… và 2 nguyên liệu khác');
    expect(message.lines.some((line) => line.includes('Chuyển khoản QR'))).toBe(true);
  });

  it('refuses facts of the wrong shape', () => {
    expect(() => renderNotification('cash_difference', {}, createI18n(), 'vi')).toThrow();
  });

  it('keeps a message within the Discord limit', () => {
    const content = toDiscordContent({ title: 'T', lines: ['x'.repeat(3000)] });
    expect(content.length).toBe(2000);
  });
});
