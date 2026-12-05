import { Module } from '@nestjs/common';

import { ENV } from '../../config/env.js';
import { BranchesModule } from '../branches/branches.module.js';
import {
  DISCORD_TRANSPORT,
  FetchDiscordTransport,
  RecordingDiscordTransport,
} from './discord-transport.js';
import { DiscordChannel } from './notification-channels.js';
import { NotificationsService } from './notifications.service.js';

import type { Env } from '../../config/env.js';

/**
 * Outgoing messages (D-33, M7-07): Discord webhooks now, push notifications later. A leaf module:
 * others import it and call `NotificationsService.notify`; it imports only branches.
 */
@Module({
  imports: [BranchesModule],
  providers: [
    {
      provide: DISCORD_TRANSPORT,
      inject: [ENV],
      // Tests never reach Discord, whatever the environment says (AGENTS.md).
      useFactory: (env: Env) =>
        env.NODE_ENV === 'test' ? new RecordingDiscordTransport() : new FetchDiscordTransport(),
    },
    DiscordChannel,
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
