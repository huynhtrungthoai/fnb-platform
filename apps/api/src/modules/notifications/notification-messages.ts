import { z } from 'zod';

import { localizedTextSchema, PAYMENT_METHODS } from '@fnb/contract';
import { formatDate, formatDateTime, formatMoney, localize } from '@fnb/i18n';

import type { Locale } from '@fnb/contract';
import type { createI18n } from '@fnb/i18n';

type I18nInstance = ReturnType<typeof createI18n>;

const branchRef = z.object({ code: z.string(), name: z.string() });
const money = z.number().int();

/** Facts of each kind of message (D-33, 04 "Thông báo"); stored in `notifications.params`. */
export const NOTIFICATION_PARAM_SCHEMAS = {
  /** RPT-52: the end-of-day report of a branch. */
  daily_report: z.object({
    branch: branchRef,
    businessDate: z.string(),
    orderCount: z.number().int(),
    averageOrder: money,
    gross: money,
    discount: money,
    refund: money,
    net: money,
    payments: z.array(z.object({ method: z.enum(PAYMENT_METHODS), amount: money, refund: money })),
    voided: money,
    voidedAfterKitchen: money,
    sessions: z.array(z.object({ code: z.string(), cashier: z.string(), difference: money })),
    cashDifference: money,
    openSessionCount: z.number().int(),
    flaggedCount: z.number().int(),
    lowStock: z.array(
      z.object({ name: localizedTextSchema, status: z.enum(['low', 'out', 'negative']) }),
    ),
    lowStockCount: z.number().int(),
  }),
  /** A cashier session closed with counted cash different from the expected cash. */
  cash_difference: z.object({
    branch: branchRef,
    sessionCode: z.string(),
    cashier: z.string(),
    businessDate: z.string(),
    expected: money,
    counted: money,
    difference: money,
    note: z.string().nullable(),
  }),
  /** An account locked after five wrong PINs (10, CORE-14). */
  account_locked: z.object({
    username: z.string(),
    fullName: z.string(),
    attempts: z.number().int(),
    lockedUntil: z.string().nullable(),
    timeZone: z.string(),
  }),
  /** Commands of a `/sync/push` that came back flagged or refused for a data problem. */
  sync_flagged: z.object({
    branch: branchRef,
    deviceCode: z.string(),
    codes: z.array(z.object({ code: z.string(), count: z.number().int() })),
  }),
  /** A background job that ran out of attempts (system error). */
  job_failed: z.object({
    queue: z.string(),
    jobName: z.string(),
    jobId: z.string(),
    attempts: z.number().int(),
    reason: z.string(),
  }),
  /** D-66, M7-15: a refund recorded with a flag to check. */
  refund_flagged: z.object({
    branch: branchRef,
    code: z.string(),
    invoiceNumber: z.string(),
    amount: money,
    flags: z.array(z.string()),
  }),
  /** `notify-test` command: checks a channel is wired. */
  test: z.object({ branch: branchRef.nullable() }),
} as const;

/** What a message is about. */
export type NotificationKind = keyof typeof NOTIFICATION_PARAM_SCHEMAS;

/** Facts of a message of the kind. */
export type NotificationParams<K extends NotificationKind> = z.infer<
  (typeof NOTIFICATION_PARAM_SCHEMAS)[K]
>;

/** Every kind, for validation of stored rows. */
export const NOTIFICATION_KINDS = Object.keys(NOTIFICATION_PARAM_SCHEMAS) as NotificationKind[];

/** True when the value names a kind of message. */
export function isNotificationKind(value: string): value is NotificationKind {
  return value in NOTIFICATION_PARAM_SCHEMAS;
}

/** A message written in one language, before a channel shapes it. */
export interface RenderedNotification {
  title: string;
  lines: string[];
}

/** How many low-stock ingredients the end-of-day report names before "… and n more". */
export const LOW_STOCK_LISTED = 10;

const MAX_REASON = 300;

/**
 * Writes a message in the channel's language from its stored facts. Every word comes from the
 * `notifications` namespace (and the shared method, status and error names); nothing is typed
 * here. Messages never carry PINs, keys or customer phone numbers (04 "Thông báo").
 */
export function renderNotification(
  kind: NotificationKind,
  raw: unknown,
  i18n: I18nInstance,
  locale: Locale,
): RenderedNotification {
  const t = (key: string, options: Record<string, unknown> = {}) =>
    i18n.t(key, { ...options, defaultValue: key });
  const vnd = (amount: number) => formatMoney(amount, locale);
  const branchName = (branch: { code: string; name: string } | null) =>
    branch ? `${branch.name} (${branch.code})` : t('notifications:systemChannel');
  const errorText = (code: string) => i18n.t(`errors:${code}`, { defaultValue: code });

  switch (kind) {
    case 'daily_report': {
      const p = NOTIFICATION_PARAM_SCHEMAS.daily_report.parse(raw);
      const lines: string[] = [];
      if (p.orderCount === 0 && p.refund === 0) {
        lines.push(t('notifications:dailyReport.noSales'));
      } else {
        lines.push(
          t('notifications:dailyReport.orders', {
            count: p.orderCount,
            average: vnd(p.averageOrder),
          }),
          t('notifications:dailyReport.gross', { amount: vnd(p.gross) }),
          t('notifications:dailyReport.discount', { amount: vnd(p.discount) }),
          t('notifications:dailyReport.refund', { amount: vnd(p.refund) }),
          t('notifications:dailyReport.net', { amount: vnd(p.net) }),
        );
        if (p.payments.length > 0) {
          lines.push('', t('notifications:dailyReport.paymentsTitle'));
          for (const row of p.payments) {
            const method = t(`reports:methods.${row.method}`);
            lines.push(
              row.refund > 0
                ? `- ${t('notifications:dailyReport.paymentWithRefund', { method, amount: vnd(row.amount), refund: vnd(row.refund) })}`
                : `- ${t('notifications:dailyReport.payment', { method, amount: vnd(row.amount) })}`,
            );
          }
        }
      }
      if (p.voided > 0) {
        lines.push(
          '',
          t('notifications:dailyReport.voided', {
            amount: vnd(p.voided),
            afterKitchen: vnd(p.voidedAfterKitchen),
          }),
        );
      }
      if (p.sessions.length > 0) {
        lines.push(
          '',
          t('notifications:dailyReport.sessionsTitle', { total: vnd(p.cashDifference) }),
        );
        for (const session of p.sessions) {
          lines.push(
            `- ${t('notifications:dailyReport.session', { code: session.code, cashier: session.cashier, difference: vnd(session.difference) })}`,
          );
        }
      }
      if (p.openSessionCount > 0) {
        lines.push(t('notifications:dailyReport.openSessions', { count: p.openSessionCount }));
      }
      if (p.flaggedCount > 0) {
        lines.push(t('notifications:dailyReport.flagged', { count: p.flaggedCount }));
      }
      if (p.lowStockCount > 0) {
        lines.push('', t('notifications:dailyReport.lowStockTitle', { count: p.lowStockCount }));
        for (const item of p.lowStock) {
          lines.push(
            `- ${t('notifications:dailyReport.lowStockItem', { name: localize(item.name, locale), status: t(`inventory:stockStatus.${item.status}`) })}`,
          );
        }
        if (p.lowStockCount > p.lowStock.length) {
          lines.push(
            t('notifications:dailyReport.lowStockMore', {
              count: p.lowStockCount - p.lowStock.length,
            }),
          );
        }
      }
      return {
        title: t('notifications:dailyReport.title', {
          date: formatDate(p.businessDate, locale, 'UTC'),
          branch: branchName(p.branch),
        }),
        lines,
      };
    }
    case 'cash_difference': {
      const p = NOTIFICATION_PARAM_SCHEMAS.cash_difference.parse(raw);
      return {
        title: t('notifications:cashDifference.title', { branch: branchName(p.branch) }),
        lines: [
          t('notifications:cashDifference.session', {
            code: p.sessionCode,
            cashier: p.cashier,
            date: formatDate(p.businessDate, locale, 'UTC'),
          }),
          t('notifications:cashDifference.amounts', {
            expected: vnd(p.expected),
            counted: vnd(p.counted),
            difference: vnd(p.difference),
          }),
          ...(p.note ? [t('notifications:cashDifference.note', { note: p.note })] : []),
        ],
      };
    }
    case 'account_locked': {
      const p = NOTIFICATION_PARAM_SCHEMAS.account_locked.parse(raw);
      return {
        title: t('notifications:accountLocked.title'),
        lines: [
          t('notifications:accountLocked.user', {
            name: p.fullName,
            username: p.username,
            attempts: p.attempts,
          }),
          p.lockedUntil
            ? t('notifications:accountLocked.until', {
                time: formatDateTime(p.lockedUntil, locale, p.timeZone),
              })
            : t('notifications:accountLocked.manual'),
        ],
      };
    }
    case 'sync_flagged': {
      const p = NOTIFICATION_PARAM_SCHEMAS.sync_flagged.parse(raw);
      const total = p.codes.reduce((sum, row) => sum + row.count, 0);
      return {
        title: t('notifications:syncFlagged.title', { branch: branchName(p.branch) }),
        lines: [
          t('notifications:syncFlagged.device', { device: p.deviceCode, count: total }),
          ...p.codes.map(
            (row) =>
              `- ${t('notifications:syncFlagged.code', { text: errorText(row.code), count: row.count })}`,
          ),
          t('notifications:syncFlagged.hint'),
        ],
      };
    }
    case 'job_failed': {
      const p = NOTIFICATION_PARAM_SCHEMAS.job_failed.parse(raw);
      return {
        title: t('notifications:jobFailed.title'),
        lines: [
          t('notifications:jobFailed.job', {
            queue: p.queue,
            job: p.jobName,
            id: p.jobId,
            attempts: p.attempts,
          }),
          t('notifications:jobFailed.reason', { reason: p.reason.slice(0, MAX_REASON) }),
          t('notifications:jobFailed.hint'),
        ],
      };
    }
    case 'refund_flagged': {
      const p = NOTIFICATION_PARAM_SCHEMAS.refund_flagged.parse(raw);
      return {
        title: t('notifications:refundFlagged.title', { branch: branchName(p.branch) }),
        lines: [
          t('notifications:refundFlagged.refund', {
            code: p.code,
            invoice: p.invoiceNumber,
            amount: vnd(p.amount),
          }),
          ...p.flags.map(
            (flag) => `- ${t('notifications:refundFlagged.flag', { text: errorText(flag) })}`,
          ),
          t('notifications:refundFlagged.hint'),
        ],
      };
    }
    case 'test': {
      const p = NOTIFICATION_PARAM_SCHEMAS.test.parse(raw);
      return {
        title: t('notifications:test.title', { branch: branchName(p.branch) }),
        lines: [t('notifications:test.body')],
      };
    }
    default: {
      const unknownKind: never = kind;
      throw new Error(`Unknown notification kind ${String(unknownKind)}`);
    }
  }
}
