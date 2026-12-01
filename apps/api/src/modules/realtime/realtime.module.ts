import { Module } from '@nestjs/common';

import { SessionModule } from '../auth/session/session.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { RealtimeAuthenticator } from './realtime-auth.js';
import { RealtimeGateway } from './realtime.gateway.js';

/** Socket.IO gateway (M1-26, D-25). Modules push events through `RealtimeGateway`. */
@Module({
  imports: [SessionModule, RbacModule, DevicesModule],
  providers: [RealtimeAuthenticator, RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
