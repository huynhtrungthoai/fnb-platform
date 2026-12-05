import { Module } from '@nestjs/common';

import { ApprovalsModule } from '../approvals/approvals.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { CashModule } from '../cash/cash.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { KitchenModule } from '../kitchen/kitchen.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { UsersModule } from '../users/users.module.js';
import { SyncPushService } from './sync-push.service.js';
import { SyncSnapshotService } from './sync-snapshot.service.js';
import { SyncController } from './sync.controller.js';

/** Snapshot for offline POS and the outbox push (plans/04-architecture.md "Offline POS"). */
@Module({
  imports: [
    ApprovalsModule,
    BranchesModule,
    CashModule,
    CatalogModule,
    DevicesModule,
    KitchenModule,
    NotificationsModule,
    OrdersModule,
    PaymentsModule,
    RbacModule,
    UsersModule,
  ],
  controllers: [SyncController],
  providers: [SyncPushService, SyncSnapshotService],
})
export class SyncModule {}
