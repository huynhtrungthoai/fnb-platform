import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { getBusinessDayRange, uuidv7 } from '@fnb/utils';

import { ENV, loadEnv } from '../../config/env.js';
import { createBranch } from '../../test/auth-helpers.js';
import { createReportShop, refundOrder, sell } from '../../test/report-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { RefundAlertsService } from '../payments/refund-alerts.service.js';
import { DailyReportService } from '../reports/daily-report.service.js';
import { users } from '../users/schema.js';
import { UserCredentialsService } from '../users/user-credentials.service.js';
import { DISCORD_TRANSPORT, DiscordRejectedError } from './discord-transport.js';
import { NotificationsService } from './notifications.service.js';
import { notifications } from './schema.js';

import type { ReportShop } from '../../test/report-helpers.js';
import type { TestApp } from '../../test/test-app.js';
import type { RecordingDiscordTransport } from './discord-transport.js';

/** M7-07: the `notifications` module, the end-of-day report and the operational alerts. */

const MAIN_WEBHOOK = 'https://discord.test/api/webhooks/1/main';
const Q1_WEBHOOK = 'https://discord.test/api/webhooks/2/q1';

let test: TestApp;
let shop: ReportShop;
let transport: RecordingDiscordTransport;

beforeAll(async () => {
  test = await createTestApp({
    customize: (builder) =>
      builder.overrideProvider(ENV).useValue({
        ...loadEnv(),
        DISCORD_WEBHOOK_URL: MAIN_WEBHOOK,
        DISCORD_BRANCH_WEBHOOKS: new Map([['Q1', Q1_WEBHOOK]]),
        NOTIFICATIONS_LOCALE: 'vi',
      }),
  });
  transport = test.app.get<RecordingDiscordTransport>(DISCORD_TRANSPORT);
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
  transport.clear();
  shop = await createReportShop(test, 'Q1');
});

/** Waits until the background job has posted `count` messages. */
async function posted(count: number, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (transport.sent.length < count) {
    if (Date.now() > deadline) {
      throw new Error(`expected ${String(count)} messages, got ${String(transport.sent.length)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return transport.sent;
}

async function statusOf(dedupeKey: string, wanted: string, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const [row] = await test.db
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, dedupeKey));
    if (row?.status === wanted || Date.now() > deadline) {
      return row;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('end-of-day report (RPT-52)', () => {
  it('posts the figures of the day to the branch channel, once', async () => {
    await sell(test, shop, { hotdogs: 2 });
    const refunded = await sell(test, shop, { coffees: 1, method: 'bank_transfer' });
    await refundOrder(test, shop, refunded.id, null);
    const reports = test.app.get(DailyReportService);

    expect(await reports.send(shop.branchId, shop.today)).toBe('queued');
    const [message] = await posted(1);
    expect(message?.webhookUrl).toBe(Q1_WEBHOOK);
    const content = message?.message.content ?? '';
    expect(content).toContain('Báo cáo cuối ngày');
    expect(content).toContain('Q1');
    expect(content).toContain('Số đơn: 2');
    expect(content).toMatch(/Doanh thu thuần: 90\.000\s₫/);
    expect(content).toContain('Chuyển khoản');
    expect(content).not.toMatch(/notifications:|reports:/);

    expect(await reports.send(shop.branchId, shop.today)).toBe('duplicate');
  });

  it('is queued by the sweep once the business day of each active branch closes', async () => {
    await createBranch(test, 'Q3');
    const reports = test.app.get(DailyReportService);
    const { end } = getBusinessDayRange(shop.today);
    const justAfter = new Date(end.getTime() + 10 * 60_000);
    expect(await reports.sweep(justAfter)).toBe(2);
    const sent = await posted(2);
    // Q3 has no channel of its own: its report goes to the main channel.
    expect(sent.map((entry) => entry.webhookUrl).sort()).toEqual([MAIN_WEBHOOK, Q1_WEBHOOK]);
    expect(await reports.sweep(justAfter)).toBe(0);
    // A day closed long ago is not reported on start-up.
    expect(await reports.sweep(new Date(end.getTime() + 13 * 3600_000))).toBe(0);
  });
});

describe('operational alerts', () => {
  it('alerts the branch channel about a session closed with a cash difference', async () => {
    await sell(test, shop, { hotdogs: 1 });
    await test.http
      .post(`/cash-sessions/${shop.sessionId}/close`)
      .set(shop.cashier.headers(shop.branchId))
      .send({ counts: null, countedAmount: 540_000, note: 'Thiếu tiền lẻ', lastSeq: null })
      .expect(200);
    const [message] = await posted(1);
    expect(message?.webhookUrl).toBe(Q1_WEBHOOK);
    expect(message?.message.content).toContain('chênh lệch quỹ');
    expect(message?.message.content).toMatch(/-5\.000\s₫/);
    expect(message?.message.content).toContain('Thiếu tiền lẻ');
  });

  it('alerts the main channel about a locked account, without any secret', async () => {
    const [cashier] = await test.db.select().from(users).where(eq(users.id, shop.cashier.userId));
    await test.app.get(UserCredentialsService).recordOfflineFailures(shop.cashier.userId, 5);
    const [message] = await posted(1);
    expect(message?.webhookUrl).toBe(MAIN_WEBHOOK);
    expect(message?.message.content).toContain('Tài khoản bị khoá');
    expect(message?.message.content).toContain(cashier?.username ?? '?');
    expect(message?.message.content).not.toContain('135790');
  });

  it('alerts the branch channel about a broken synced command, once per push', async () => {
    const command = {
      id: uuidv7(),
      seq: 1,
      type: 'order.unknown',
      aggregateId: null,
      occurredAt: new Date().toISOString(),
      catalogVersion: null,
      calcVersion: null,
      payload: {},
    };
    const response = await test.http
      .post('/sync/push')
      .set(shop.cashier.headers(shop.branchId))
      .send({ commands: [command, { ...command, id: uuidv7(), seq: 2 }] })
      .expect(200);
    expect(response.body).toMatchObject({ data: { results: [{ outcome: 'rejected' }, {}] } });
    const [message] = await posted(1);
    expect(message?.message.content).toContain('Lệnh đồng bộ cần xem lại');
    expect(message?.message.content).toContain('(2)');
  });
});

describe('flagged refunds (D-66, M7-15)', () => {
  it('posts a flagged refund to the branch channel once, beside the realtime alert', async () => {
    const alerts = test.app.get(RefundAlertsService);
    const payload = {
      id: uuidv7(),
      code: 'HT-Q1-0002',
      orderId: uuidv7(),
      invoiceNumber: 'Q1-P01-0007',
      amount: 45_000,
      cashSessionId: shop.sessionId,
      flags: ['REFUND_AFTER_REJECT'],
      branchId: shop.branchId,
    };
    await alerts.flagged(payload);
    await alerts.flagged(payload);
    const [message] = await posted(1);
    expect(message?.webhookUrl).toBe(Q1_WEBHOOK);
    expect(message?.message.content).toContain('Lần hoàn tiền cần kiểm tra');
    expect(message?.message.content).toContain('HT-Q1-0002');
    expect(message?.message.content).toContain('Q1-P01-0007');
    expect(message?.message.content).toContain('Máy chủ đã từ chối lần hoàn này');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(transport.sent).toHaveLength(1);
  });
});

describe('delivery', () => {
  it('retries a channel that is down and marks a refused webhook failed', async () => {
    const service = test.app.get(NotificationsService);
    transport.failures.push(new Error('Discord is unavailable (HTTP 503), will retry'));
    expect(
      await service.notify({
        kind: 'test',
        branchId: shop.branchId,
        dedupeKey: 'retry-me',
        params: { branch: { code: 'Q1', name: 'Q1' } },
      }),
    ).toBe('queued');
    const sent = await statusOf('retry-me', 'sent');
    expect(sent).toMatchObject({ status: 'sent', attempts: 2, channels: ['discord'] });

    transport.failures.push(new DiscordRejectedError(404));
    await service.notify({
      kind: 'test',
      branchId: null,
      dedupeKey: 'refused',
      params: { branch: null },
    });
    const failed = await statusOf('refused', 'failed');
    expect(failed).toMatchObject({ status: 'failed', lastError: expect.stringContaining('404') });
    expect(failed?.lastError).not.toContain('discord.test');
  });
});
