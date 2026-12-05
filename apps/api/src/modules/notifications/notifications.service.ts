import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, lt, sql } from 'drizzle-orm';
import { z } from 'zod';

import { createI18n } from '@fnb/i18n';

import { ENV } from '../../config/env.js';
import { DB } from '../../db/database.js';
import {
  DEFAULT_JOB_OPTIONS,
  QueueService,
  UnrecoverableError,
} from '../../queue/queue.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { DiscordRejectedError } from './discord-transport.js';
import { DiscordChannel } from './notification-channels.js';
import {
  isNotificationKind,
  NOTIFICATION_PARAM_SCHEMAS,
  renderNotification,
} from './notification-messages.js';
import { notifications } from './schema.js';

import type { Env } from '../../config/env.js';
import type { Database } from '../../db/database.js';
import type { FailedJobEvent } from '../../queue/queue.service.js';
import type { NotificationChannel, NotificationTarget } from './notification-channels.js';
import type { NotificationKind, NotificationParams } from './notification-messages.js';
import type { OnModuleInit } from '@nestjs/common';

/** Queue of the outgoing messages (D-25, D-33). */
export const NOTIFICATIONS_QUEUE = 'notifications';
/** Job sending one stored message. */
export const DELIVER_JOB = 'deliver';
/** Job queueing again the messages a crash left pending between insert and queue. */
export const SWEEP_JOB = 'sweep-notifications';
/** How often the sweep runs. */
export const SWEEP_EVERY_MS = 10 * 60 * 1000;
/** A pending message older than this has lost its job. */
const STALE_PENDING_MS = 5 * 60 * 1000;

const jobSchema = z.object({ notificationId: z.uuid().optional() });

/** A message to send. */
export interface NotifyInput<K extends NotificationKind> {
  kind: K;
  /** Branch the message is about; null for the whole shop. */
  branchId: string | null;
  /** Same key, same message: a second call sends nothing. */
  dedupeKey: string;
  params: NotificationParams<K>;
}

/** What `notify` did. */
export type NotifyOutcome = 'queued' | 'duplicate' | 'not_configured' | 'error';

/** Outcome of the delivery job. */
export type DeliveryOutcome = 'sent' | 'skipped' | 'already' | 'missing';

/**
 * The only place that talks to outside channels (04 "Thông báo", D-33). Modules call `notify`;
 * the message is stored once by its dedupe key, then sent by a queued job with retries, in the
 * channel's language. Sending never fails the caller's operation.
 */
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger('Notifications');
  private readonly channels: NotificationChannel[];

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly queues: QueueService,
    private readonly branches: BranchesService,
    discord: DiscordChannel,
  ) {
    // TODO(M7-15): add the push channel (Firebase Cloud Messaging) once there is an account.
    this.channels = [discord];
  }

  async onModuleInit(): Promise<void> {
    this.queues.register(NOTIFICATIONS_QUEUE, jobSchema, async (job) => {
      if (job.name === SWEEP_JOB) {
        return this.sweep();
      }
      return job.data.notificationId
        ? this.deliver(job.data.notificationId, job.attemptsMade)
        : 'missing';
    });
    this.queues.onFailedForGood((event) => {
      void this.jobFailed(event);
    });
    try {
      await this.queues.schedule(NOTIFICATIONS_QUEUE, SWEEP_JOB, SWEEP_EVERY_MS, {
        name: SWEEP_JOB,
        data: {},
      });
    } catch (error) {
      this.logger.error(`Could not schedule the notification sweep: ${String(error)}`);
    }
  }

  /** True when some channel would receive a message about the branch. */
  async isConfigured(branchId: string | null): Promise<boolean> {
    const target = await this.target(branchId);
    return this.channels.some((channel) => channel.isConfigured(target));
  }

  /** True when a message with the key was already stored. */
  async exists(dedupeKey: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.dedupeKey, dedupeKey));
    return row !== undefined;
  }

  /** Stores a message once and queues it. Never throws. */
  async notify<K extends NotificationKind>(input: NotifyInput<K>): Promise<NotifyOutcome> {
    try {
      const params = NOTIFICATION_PARAM_SCHEMAS[input.kind].parse(input.params);
      if (!(await this.isConfigured(input.branchId))) {
        return 'not_configured';
      }
      const [row] = await this.db
        .insert(notifications)
        .values({
          branchId: input.branchId,
          kind: input.kind,
          dedupeKey: input.dedupeKey,
          params,
        })
        .onConflictDoNothing({ target: notifications.dedupeKey })
        .returning({ id: notifications.id });
      if (!row) {
        return 'duplicate';
      }
      await this.enqueue(row.id);
      return 'queued';
    } catch (error) {
      this.logger.error(`Could not queue ${input.kind} ${input.dedupeKey}: ${String(error)}`);
      return 'error';
    }
  }

  /** Sends a stored message on every configured channel. Throws to retry. */
  async deliver(id: string, attemptsMade = 0): Promise<DeliveryOutcome> {
    const [row] = await this.db.select().from(notifications).where(eq(notifications.id, id));
    if (!row) {
      return 'missing';
    }
    if (row.status !== 'pending') {
      return 'already';
    }
    if (!isNotificationKind(row.kind)) {
      await this.finish(id, 'failed', [], `Unknown kind ${row.kind}`);
      return 'skipped';
    }
    const target = await this.target(row.branchId);
    const locale = this.env.NOTIFICATIONS_LOCALE;
    const message = renderNotification(row.kind, row.params, createI18n({ locale }), locale);
    const used: string[] = [];
    try {
      for (const channel of this.channels) {
        if ((await channel.deliver(target, message)) === 'sent') {
          used.push(channel.name);
        }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const isFinal =
        error instanceof DiscordRejectedError ||
        attemptsMade + 1 >= (DEFAULT_JOB_OPTIONS.attempts ?? 1);
      await this.db
        .update(notifications)
        .set({
          attempts: sql`${notifications.attempts} + 1`,
          lastError: reason,
          ...(isFinal ? { status: 'failed' } : {}),
        })
        .where(eq(notifications.id, id));
      throw error instanceof DiscordRejectedError ? new UnrecoverableError(reason) : error;
    }
    await this.finish(id, used.length > 0 ? 'sent' : 'skipped', used, null);
    return used.length > 0 ? 'sent' : 'skipped';
  }

  /** Queues again the messages left pending by a crash between insert and queue. */
  async sweep(now: Date = new Date()): Promise<number> {
    const stale = await this.db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.status, 'pending'),
          lt(notifications.createdAt, new Date(now.getTime() - STALE_PENDING_MS)),
        ),
      )
      .limit(200);
    for (const row of stale) {
      await this.enqueue(row.id);
    }
    return stale.length;
  }

  private async enqueue(id: string): Promise<void> {
    try {
      // One job per message: the sweep queueing it again while it waits adds nothing.
      await this.queues.enqueue(
        NOTIFICATIONS_QUEUE,
        DELIVER_JOB,
        { notificationId: id },
        {
          jobId: `notify-${id}`,
        },
      );
    } catch (error) {
      this.logger.error(`Could not queue notification ${id}: ${String(error)}`);
    }
  }

  private async finish(
    id: string,
    status: 'sent' | 'skipped' | 'failed',
    channels: string[],
    lastError: string | null,
  ): Promise<void> {
    await this.db
      .update(notifications)
      .set({
        status,
        channels,
        lastError,
        attempts: sql`${notifications.attempts} + 1`,
        sentAt: status === 'sent' ? new Date() : null,
      })
      .where(eq(notifications.id, id));
  }

  private async target(branchId: string | null): Promise<NotificationTarget> {
    if (!branchId) {
      return { branchId: null, branchCode: null };
    }
    try {
      const branch = await this.branches.getById(branchId);
      return { branchId, branchCode: branch.code };
    } catch {
      return { branchId, branchCode: null };
    }
  }

  /** "Lỗi hệ thống" alert (04): a job that ran out of attempts, except messages themselves. */
  private async jobFailed(event: FailedJobEvent): Promise<void> {
    if (event.queue === NOTIFICATIONS_QUEUE) {
      return;
    }
    await this.notify({
      kind: 'job_failed',
      branchId: null,
      dedupeKey: `job-failed:${event.queue}:${event.jobId}:${String(event.attemptsMade)}`,
      params: {
        queue: event.queue,
        jobName: event.jobName,
        jobId: event.jobId,
        attempts: event.attemptsMade,
        reason: event.reason,
      },
    });
  }
}
