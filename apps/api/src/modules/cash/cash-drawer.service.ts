import { Inject, Injectable } from '@nestjs/common';

import { DB } from '../../db/database.js';
import { PermissionGate } from '../approvals/permission-gate.js';
import { AuditService } from '../audit/audit.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database } from '../../db/database.js';
import type { DeviceEventResult, RecordDrawerOpening } from '@fnb/contract';

/** Entity name of a drawer opening in the audit log; the id is the one the device made. */
const ENTITY = 'cash_drawer_opening';

/**
 * The drawer opened without a sale (PRINT-07, D-53): `order.open_drawer`, a reason, and a row in
 * the audit log. The device opens the drawer by itself; this only records it, once per id.
 * Opening it with the bill of a cash payment is part of that print (`OrderPrintsService`).
 */
@Injectable()
export class CashDrawerService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly gate: PermissionGate,
    private readonly audit: AuditService,
  ) {}

  async recordOpening(
    context: CommandContext,
    input: RecordDrawerOpening,
  ): Promise<DeviceEventResult> {
    const gate = await this.gate.authorize(context, 'order.open_drawer');
    const isNew = await this.db.transaction(async (tx) => {
      if (await this.audit.has('cash_drawer.open', ENTITY, input.id, tx)) {
        return false;
      }
      await this.audit.record(
        {
          action: 'cash_drawer.open',
          actorUserId: context.actorUserId,
          branchId: context.branchId,
          deviceId: context.deviceId,
          entityType: ENTITY,
          entityId: input.id,
          after: { reason: input.reason, cashSessionId: input.cashSessionId },
          metadata: {
            isOffline: context.mode === 'offline',
            occurredAt: context.occurredAt.toISOString(),
            ...(gate.approverUserId
              ? { approval: { approverUserId: gate.approverUserId, reason: gate.reason } }
              : {}),
          },
        },
        tx,
      );
      return true;
    });
    return { id: input.id, isDuplicate: !isNew };
  }
}
