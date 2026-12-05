import { Injectable, Logger } from '@nestjs/common';

import { BranchesService } from '../branches/branches.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RbacService } from '../rbac/rbac.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

import type { RealtimeEventPayload } from '@fnb/contract';

/**
 * Tells the branch's managers about a refund recorded with a flag to check (D-66): in realtime on
 * Admin to the holders of `cash.approve_session` at the branch, who approve its sessions, and on
 * the branch's Discord channel through the `notifications` module (M7-15). Push notifications to
 * those managers wait for Firebase (TODO(M7-15) in `NotificationsService`).
 */
@Injectable()
export class RefundAlertsService {
  private readonly logger = new Logger('RefundAlerts');

  constructor(
    private readonly rbac: RbacService,
    private readonly realtime: RealtimeGateway,
    private readonly branches: BranchesService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Sends `refund.flagged` and the Discord alert; called once the refund is committed. Never throws. */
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
    try {
      const branch = await this.branches.getById(payload.branchId);
      await this.notifications.notify({
        kind: 'refund_flagged',
        branchId: payload.branchId,
        dedupeKey: `refund-flagged:${payload.id}`,
        params: {
          branch: { code: branch.code, name: branch.name },
          code: payload.code,
          invoiceNumber: payload.invoiceNumber,
          amount: payload.amount,
          flags: payload.flags,
        },
      });
    } catch (error) {
      this.logger.warn(`Could not post refund ${payload.id} to Discord: ${String(error)}`);
    }
  }
}
