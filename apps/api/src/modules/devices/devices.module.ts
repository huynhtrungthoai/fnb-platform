import { Module } from '@nestjs/common';

import { SessionModule } from '../auth/session/session.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { UsersModule } from '../users/users.module.js';
import { DevicesController } from './devices.controller.js';
import { DevicesRepository } from './devices.repository.js';
import { DevicesService } from './devices.service.js';
import { PrintTemplatesController } from './print-templates.controller.js';
import { PrintTemplatesService } from './print-templates.service.js';
import { PrintersController } from './printers.controller.js';
import { PrintersService } from './printers.service.js';

/** POS and KDS devices, the staff sessions opened on them, branch printers (CORE-30 → 33, 18). */
@Module({
  imports: [SessionModule, BranchesModule, RbacModule, UsersModule],
  controllers: [DevicesController, PrintersController, PrintTemplatesController],
  providers: [DevicesRepository, DevicesService, PrintersService, PrintTemplatesService],
  exports: [DevicesService, PrintersService, PrintTemplatesService],
})
export class DevicesModule {}
