import { Injectable } from '@nestjs/common';

import { RealtimeGateway } from '../realtime/realtime.gateway.js';

/**
 * Tells clients that the menu changed (MENU-40, 04 "Realtime"). The version itself is bumped by
 * database triggers in the same transaction as the change (migration 0014); this is only the
 * push, so a lost event costs a delay, never a wrong menu.
 */
@Injectable()
export class CatalogEvents {
  constructor(private readonly realtime: RealtimeGateway) {}

  /** The shared menu changed: every branch. */
  sharedChanged(): void {
    this.realtime.emitToAll('catalog.changed', { branchId: null });
  }

  /** One branch's prices, switches or sold-out marks changed. */
  branchChanged(branchId: string): void {
    this.realtime.emitToBranch(branchId, 'catalog.changed', { branchId });
  }
}
