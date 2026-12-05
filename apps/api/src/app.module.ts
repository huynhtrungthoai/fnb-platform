import { Module } from '@nestjs/common';

import { CommonModule } from './common/common.module.js';
import { RateLimitModule } from './common/rate-limit/rate-limit.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BranchesModule } from './modules/branches/branches.module.js';
import { CashModule } from './modules/cash/cash.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { DocsModule } from './modules/docs/docs.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { KitchenModule } from './modules/kitchen/kitchen.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { RbacModule } from './modules/rbac/rbac.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SyncModule } from './modules/sync/sync.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { QueueModule } from './queue/queue.module.js';
import { RedisModule } from './redis/redis.module.js';

@Module({
  imports: [
    ConfigModule,
    CommonModule,
    DatabaseModule,
    RedisModule,
    QueueModule,
    RateLimitModule,
    AuthModule,
    AuditModule,
    BranchesModule,
    CashModule,
    CatalogModule,
    DocsModule,
    HealthModule,
    InventoryModule,
    KitchenModule,
    MediaModule,
    NotificationsModule,
    OrdersModule,
    PaymentsModule,
    RbacModule,
    RealtimeModule,
    ReportsModule,
    SyncModule,
    UsersModule,
  ],
})
export class AppModule {}
