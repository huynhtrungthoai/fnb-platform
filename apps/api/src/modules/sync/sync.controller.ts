import { Controller, HttpCode, Get, Post } from '@nestjs/common';

import { syncPushResultSchema, syncPushSchema, syncSnapshotSchema } from '@fnb/contract';

import { Auth, Authenticated } from '../../common/decorators/access.decorators.js';
import { AppError } from '../../common/errors/app-error.js';
import { ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { DevicesService } from '../devices/devices.service.js';
import { SyncPushService } from './sync-push.service.js';
import { SyncSnapshotService } from './sync-snapshot.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { SyncPush, SyncPushResult, SyncSnapshot } from '@fnb/contract';

/**
 * Offline sync of a POS device (SYNC-01 → 07). Both endpoints need a staff session on a
 * registered device; they work for the device's branch. Each command of a push is checked
 * against the permissions of the person who made it, not of whoever is signed in now.
 */
@Controller('sync')
export class SyncController {
  constructor(
    private readonly devices: DevicesService,
    private readonly snapshots: SyncSnapshotService,
    private readonly pushes: SyncPushService,
  ) {}

  @Authenticated()
  @ZResponse(syncSnapshotSchema, { summary: 'Everything the device needs to sell offline' })
  @Get('snapshot')
  async snapshot(@Auth() auth: AuthContext): Promise<SyncSnapshot> {
    return this.snapshots.snapshot(this.requireDevice(auth));
  }

  @Authenticated()
  @ZResponse(syncPushResultSchema, { summary: 'Apply outbox commands once each, in seq order' })
  @HttpCode(200)
  @Post('push')
  async push(
    @Auth() auth: AuthContext,
    @ZBody(syncPushSchema) body: SyncPush,
  ): Promise<SyncPushResult> {
    const deviceId = this.requireDevice(auth);
    const branchId = await this.devices.requireActiveBranch(deviceId);
    return this.pushes.push({ deviceId, branchId }, body.commands);
  }

  private requireDevice(auth: AuthContext): string {
    if (!auth.deviceId) {
      throw new AppError('DEVICE_SESSION_REQUIRED', 'Sync needs a staff session on a device');
    }
    return auth.deviceId;
  }
}
