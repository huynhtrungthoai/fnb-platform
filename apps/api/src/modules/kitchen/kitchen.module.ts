import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { OrderKitchenRelay } from '../orders/order-kitchen-relay.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { KitchenPickupService } from './kitchen-pickup.service.js';
import { KitchenStationsController } from './kitchen-stations.controller.js';
import { KitchenStationsService } from './kitchen-stations.service.js';
import { KitchenTicketsController } from './kitchen-tickets.controller.js';
import { KitchenTicketsService } from './kitchen-tickets.service.js';

import type { OnModuleInit } from '@nestjs/common';

/** Kitchen stations, routing and kitchen tickets (plans/13-tables-kitchen.md). */
@Module({
  imports: [BranchesModule, OrdersModule, RealtimeModule],
  controllers: [KitchenStationsController, KitchenTicketsController],
  providers: [KitchenStationsService, KitchenTicketsService, KitchenPickupService],
  exports: [KitchenStationsService, KitchenTicketsService],
})
export class KitchenModule implements OnModuleInit {
  constructor(
    private readonly relay: OrderKitchenRelay,
    private readonly tickets: KitchenTicketsService,
  ) {}

  /** Orders call the kitchen through the relay, inside their own transaction. */
  onModuleInit(): void {
    this.relay.register({
      sent: (tx, context, order) => this.tickets.dispatch(tx, context, order),
      takenBack: (tx, context, change) => this.tickets.takeBack(tx, context, change),
      handedOver: (tx, context, orderId) => this.tickets.closeForOrder(tx, context, orderId),
    });
  }
}
