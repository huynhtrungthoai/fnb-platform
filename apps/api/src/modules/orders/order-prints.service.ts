import { Inject, Injectable } from '@nestjs/common';

import { DB } from '../../db/database.js';
import { PermissionGate } from '../approvals/permission-gate.js';
import { AuditService } from '../audit/audit.service.js';
import { OrdersService } from './orders.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database } from '../../db/database.js';
import type { DeviceEventResult, RecordPrint, RecordReprint } from '@fnb/contract';

/**
 * What the POS printed for an order (D-53, PRINT-07, PRINT-24). Printing happens on the device;
 * the server records it in the order history so the Admin sees who printed, reprinted and opened
 * the drawer with a bill. Each record carries the device's id and is written once, so an online
 * retry and the outbox (`order.print`, `order.reprint`) never count a print twice.
 */
@Injectable()
export class OrderPrintsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly gate: PermissionGate,
    private readonly audit: AuditService,
  ) {}

  /** A bill or a provisional bill went to the printer (`order.print_bill`). */
  async recordPrint(
    context: CommandContext,
    orderId: string,
    input: RecordPrint,
  ): Promise<DeviceEventResult> {
    await this.gate.authorize(context, 'order.print_bill');
    const isNew = await this.db.transaction(async (tx) => {
      await this.orders.requireAggregate(context, orderId, tx);
      return this.orders.recordEventOnce(tx, context, orderId, {
        id: input.id,
        type: 'printed',
        data: { kind: input.kind, openedDrawer: input.openedDrawer },
      });
    });
    return { id: input.id, isDuplicate: !isNew };
  }

  /**
   * A copy of a bill marked "BẢN IN LẠI (lần n)" (PRINT-24): `order.reprint`, approvable on the
   * spot; recorded in the history and the audit log with the approver.
   */
  async recordReprint(
    context: CommandContext,
    orderId: string,
    input: RecordReprint,
  ): Promise<DeviceEventResult> {
    const gate = await this.gate.authorize(context, 'order.reprint');
    const isNew = await this.db.transaction(async (tx) => {
      const aggregate = await this.orders.requireAggregate(context, orderId, tx);
      const inserted = await this.orders.recordEventOnce(tx, context, orderId, {
        id: input.id,
        type: 'reprinted',
        approverUserId: gate.approverUserId,
        reason: gate.reason,
        data: { reprintCount: input.reprintCount },
      });
      if (inserted) {
        await this.audit.record(
          {
            action: 'order.reprint',
            actorUserId: context.actorUserId,
            branchId: context.branchId,
            deviceId: context.deviceId,
            entityType: 'order',
            entityId: orderId,
            after: { reprintCount: input.reprintCount },
            metadata: {
              invoiceNumber: aggregate.order.invoiceNumber,
              isOffline: context.mode === 'offline',
              ...(gate.approverUserId
                ? { approval: { approverUserId: gate.approverUserId, reason: gate.reason } }
                : {}),
            },
          },
          tx,
        );
      }
      return inserted;
    });
    return { id: input.id, isDuplicate: !isNew };
  }
}
