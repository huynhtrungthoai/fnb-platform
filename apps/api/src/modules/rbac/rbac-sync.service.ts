import { Inject, Injectable, Logger } from '@nestjs/common';

import { DB } from '../../db/database.js';
import { REDIS } from '../../redis/redis.module.js';
import { syncPermissionCatalog } from './rbac-sync.js';
import { ACCESS_CACHE_PREFIX } from './rbac.service.js';

import type { Database } from '../../db/database.js';
import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Redis } from 'ioredis';

/** Synchronises the permission catalog into the database every time the API starts (CORE-20). */
@Injectable()
export class RbacSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger('RbacSync');

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const { added, deprecated } = await syncPermissionCatalog(this.db);
    if (added.length > 0) {
      this.logger.log(`New permissions: ${added.join(', ')}`);
    }
    if (deprecated.length > 0) {
      this.logger.warn(`Permissions no longer declared in code: ${deprecated.join(', ')}`);
    }
    if (added.length > 0 || deprecated.length > 0) {
      // Groups just gained or lost codes: cached access would hide them until it expires.
      await this.dropCachedAccess();
    }
  }

  private async dropCachedAccess(): Promise<void> {
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        `${ACCESS_CACHE_PREFIX}*`,
        'COUNT',
        500,
      );
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
      cursor = next;
    } while (cursor !== '0');
  }
}
