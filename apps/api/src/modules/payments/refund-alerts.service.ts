import { Injectable, Logger } from '@nestjs/common';

import { RbacService } from '../rbac/rbac.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

import type { RealtimeEventPayload } from '@fnb/contract';

/**
 * Tells the branch's managers about a refund recorded with a flag to check (D-66), in realtime
 * on Admin: only the holders of `cash.approve_session` at the branch, who approve its sessions.
 * Discord and push notifications come with the `notifications` module (M7-15).
 */
@Injectable()
export class RefundAlertsService {
  private readonly logger = new Logger('RefundAlerts');

  constructor(
    private readonly rbac: RbacService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Sends `refund.flagged`; called once the refund is committed. Never throws. */
  async flagged(payload: RealtimeEventPayload<'refund.flagged'>): Promise<void> {
    try {
      const userIds = await this.rbac.userIdsWithPermission(
        'cash.approve_session',
        payload.branchId,
      );
      this.realtime.emitToUsers(userIds, 'refund.flagged', payload);
    } catch (error) {
      // The refund is recorded either way; the session list still shows it to check.
      this.logger.warn(`Could not alert about refund ${payload.id}: ${String(error)}`);
    }
  }
}
