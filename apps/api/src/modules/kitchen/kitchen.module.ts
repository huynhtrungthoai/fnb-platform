import { Module } from '@nestjs/common';

import { KitchenStationsController } from './kitchen-stations.controller.js';
import { KitchenStationsService } from './kitchen-stations.service.js';

/** Kitchen stations, routing and kitchen tickets (plans/13-tables-kitchen.md). */
@Module({
  controllers: [KitchenStationsController],
  providers: [KitchenStationsService],
  exports: [KitchenStationsService],
})
export class KitchenModule {}
