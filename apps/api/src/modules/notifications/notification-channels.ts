import { Inject, Injectable } from '@nestjs/common';

import { ENV } from '../../config/env.js';
import { DISCORD_CONTENT_LIMIT, DISCORD_TRANSPORT } from './discord-transport.js';

import type { Env } from '../../config/env.js';
import type { DiscordTransport } from './discord-transport.js';
import type { RenderedNotification } from './notification-messages.js';

/** Who a message is for: a branch (its code) or the whole shop. */
export interface NotificationTarget {
  branchId: string | null;
  branchCode: string | null;
}

/** Result of one channel for one message. */
export type ChannelOutcome = 'sent' | 'not_configured';

/**
 * An outside channel (D-33). Discord is the only one in phase 1; push notifications (Firebase,
 * M7-15) plug in here once there is an account and keys.
 */
export interface NotificationChannel {
  readonly name: 'discord' | 'push';
  /** True when the channel can reach someone for the target; checked before rendering. */
  isConfigured(target: NotificationTarget): boolean;
  deliver(target: NotificationTarget, message: RenderedNotification): Promise<ChannelOutcome>;
}

/** Text of a message as Discord shows it: a bold title, then the lines. */
export function toDiscordContent(message: RenderedNotification): string {
  const content = [`**${message.title}**`, ...message.lines].join('\n');
  return content.length > DISCORD_CONTENT_LIMIT
    ? `${content.slice(0, DISCORD_CONTENT_LIMIT - 1)}…`
    : content;
}

/**
 * Discord webhooks from the environment (04 "Thông báo": the URL is a secret): a branch with its
 * own entry in `DISCORD_BRANCH_WEBHOOKS` posts there, everything else to `DISCORD_WEBHOOK_URL`.
 */
@Injectable()
export class DiscordChannel implements NotificationChannel {
  readonly name = 'discord' as const;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(DISCORD_TRANSPORT) private readonly transport: DiscordTransport,
  ) {}

  /** Webhook of the target, or null when no channel is set up. */
  webhookFor(target: NotificationTarget): string | null {
    const own = target.branchCode
      ? this.env.DISCORD_BRANCH_WEBHOOKS.get(target.branchCode.toUpperCase())
      : undefined;
    return own ?? this.env.DISCORD_WEBHOOK_URL ?? null;
  }

  isConfigured(target: NotificationTarget): boolean {
    return this.webhookFor(target) !== null;
  }

  async deliver(
    target: NotificationTarget,
    message: RenderedNotification,
  ): Promise<ChannelOutcome> {
    const webhook = this.webhookFor(target);
    if (!webhook) {
      return 'not_configured';
    }
    await this.transport.send(webhook, { content: toDiscordContent(message) });
    return 'sent';
  }
}
