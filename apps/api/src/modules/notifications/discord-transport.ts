import { Injectable } from '@nestjs/common';

/** Injection token of the Discord transport; tests get the recording one. */
export const DISCORD_TRANSPORT = Symbol('DISCORD_TRANSPORT');

/** Body of a Discord "execute webhook" call: plain text, no pings. */
export interface DiscordMessage {
  content: string;
}

/** Thrown when Discord refuses a message in a way a retry cannot fix (bad or deleted webhook). */
export class DiscordRejectedError extends Error {
  constructor(readonly status: number) {
    super(`Discord refused the message (HTTP ${String(status)})`);
    this.name = 'DiscordRejectedError';
  }
}

/** Posts a message to a Discord webhook. */
export interface DiscordTransport {
  send(webhookUrl: string, message: DiscordMessage): Promise<void>;
}

/** Discord's limit on `content`. */
export const DISCORD_CONTENT_LIMIT = 2000;

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * The real transport: `POST <webhook>?wait=true` so a message Discord did not save is an error.
 * Rate limits (429) and server errors throw a plain error and the queue retries; other 4xx are
 * final. Errors never include the webhook URL, which holds its token.
 */
@Injectable()
export class FetchDiscordTransport implements DiscordTransport {
  async send(webhookUrl: string, message: DiscordMessage): Promise<void> {
    const url = new URL(webhookUrl);
    url.searchParams.set('wait', 'true');
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        content: message.content.slice(0, DISCORD_CONTENT_LIMIT),
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) {
      return;
    }
    if (response.status === 429 || response.status >= 500) {
      throw new Error(`Discord is unavailable (HTTP ${String(response.status)}), will retry`);
    }
    throw new DiscordRejectedError(response.status);
  }
}

/**
 * Keeps messages in memory instead of posting them. Used whenever `NODE_ENV=test`, so no test can
 * reach Discord even with a webhook configured; tests read `sent` and can make it fail.
 */
@Injectable()
export class RecordingDiscordTransport implements DiscordTransport {
  readonly sent: { webhookUrl: string; message: DiscordMessage }[] = [];
  /** Errors thrown by the next sends, in order. */
  readonly failures: Error[] = [];

  send(webhookUrl: string, message: DiscordMessage): Promise<void> {
    const failure = this.failures.shift();
    if (failure) {
      return Promise.reject(failure);
    }
    this.sent.push({ webhookUrl, message });
    return Promise.resolve();
  }

  clear(): void {
    this.sent.length = 0;
    this.failures.length = 0;
  }
}
