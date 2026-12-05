import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, gt } from 'drizzle-orm';

import { isRefundFlagCode, isSyncCommandType, SYNC_PAYLOAD_SCHEMAS } from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';

import { AppError } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { isUniqueViolation } from '../../db/errors.js';
import { REDIS } from '../../redis/redis.module.js';
import { PermissionGate } from '../approvals/permission-gate.js';
import { BranchesService } from '../branches/branches.service.js';
import { CashDrawerService } from '../cash/cash-drawer.service.js';
import { CashSessionsService } from '../cash/cash-sessions.service.js';
import { devices } from '../devices/schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrderAdjustmentsService } from '../orders/order-adjustments.service.js';
import { OrderPrintsService } from '../orders/order-prints.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { RefundsService } from '../payments/refunds.service.js';
import { UserCredentialsService } from '../users/user-credentials.service.js';
import { deviceSyncStates, syncCommands } from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database } from '../../db/database.js';
import type {
  PermissionCode,
  SyncCommand,
  SyncCommandResult,
  SyncCommandType,
  SyncOutcome,
  SyncPushResult,
} from '@fnb/contract';
import type { Redis } from 'ioredis';

/** The device pushing and its branch. */
export interface PushingDevice {
  deviceId: string;
  branchId: string;
  /** Its code, for the provisional codes it showed (M3-41); read from the database when absent. */
  deviceCode?: string;
}

/** Refusals that mean a broken command, not a normal answer (an online refund refused is normal). */
const ALERTED_REJECTIONS = new Set([
  'SYNC_UNKNOWN_COMMAND',
  'VALIDATION_FAILED',
  'SYNC_SEQ_CONFLICT',
]);

/** A device clock this far ahead of the server marks its commands (04 "Giờ của thiết bị"). */
const CLOCK_SKEW_MS = 5 * 60_000;
/** One push per device at a time; a second one waits for the next try. */
const PUSH_LOCK_SECONDS = 120;

/**
 * Permission each command needs before its service runs. Discounts, voids, refunds, pay-outs,
 * prints and the drawer check their own permission inside the service (`PermissionGate`).
 */
const BASE_PERMISSION: Partial<Record<SyncCommandType, PermissionCode>> = {
  'order.create': 'order.create',
  'order.update': 'order.create',
  'order.discard': 'order.create',
  'payment.create': 'payment.take',
  'cash_session.open': 'cash.open_session',
  'cash_session.carry_over': 'cash.carry_over_orders',
  'cash_session.close': 'cash.close_session',
};

/**
 * D-65: a refund whose cash the device gave because its online push got no answer. A rejection
 * stored for it (the answer the device never got) does not stand: the command runs again, once.
 */
function hasHandedOutCash(command: SyncCommand): boolean {
  return command.type === 'order.refund' && command.payload.cashHandedOut === true;
}

/** What applying one command gave. */
interface Applied {
  outcome: SyncOutcome;
  errorCode: string | null;
  flags: string[];
  /** Code of the document the command made (M3-41). */
  documentCode?: string | null;
}

/**
 * `POST /sync/push` (SYNC-04, 07; 04 "Quy tắc khi đồng bộ"). Commands are applied once each, in
 * `seq` order, by the same services as the online endpoints in offline mode:
 *  - a command already answered is answered again from `sync_commands` (idempotency key = id);
 *  - a command after a `seq` not received yet gets `retry` (`SYNC_SEQ_GAP`): it is never refused
 *    for good, and it is applied once the missing one arrives (the device's outbox lets other
 *    orders go ahead while one waits, 04 "Outbox");
 *  - once a command gets `retry`, every later command of the same aggregate in the push gets
 *    `retry` too, so an order's commands are never applied out of order;
 *  - bad format or an unknown type: `rejected`; a data problem: applied and `flagged` (or not
 *    applied but `flagged` when the service could not apply it); a system error: `retry`;
 *  - D-65: a refund stored `rejected` that comes back with `cashHandedOut` is run again, once,
 *    offline: the rejection wrote nothing, so the refund is still recorded exactly once.
 */
@Injectable()
export class SyncPushService {
  private readonly logger = new Logger('SyncPush');

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly gate: PermissionGate,
    private readonly orders: OrdersService,
    private readonly adjustments: OrderAdjustmentsService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly sessions: CashSessionsService,
    private readonly credentials: UserCredentialsService,
    private readonly prints: OrderPrintsService,
    private readonly drawer: CashDrawerService,
    private readonly branches: BranchesService,
    private readonly notifications: NotificationsService,
  ) {}

  async push(device: PushingDevice, commands: readonly SyncCommand[]): Promise<SyncPushResult> {
    const lockKey = `sync:push:${device.deviceId}`;
    const locked = await this.redis.set(lockKey, '1', 'EX', PUSH_LOCK_SECONDS, 'NX');
    if (locked !== 'OK') {
      const contiguous = await this.contiguousSeq(device.deviceId);
      return {
        results: commands.map((command) => ({
          id: command.id,
          outcome: 'retry',
          errorCode: 'SYNC_BUSY',
        })),
        contiguousSeq: contiguous,
      };
    }
    try {
      return await this.pushLocked(device, commands);
    } finally {
      await this.redis.del(lockKey);
    }
  }

  private async pushLocked(
    pushing: PushingDevice,
    commands: readonly SyncCommand[],
  ): Promise<SyncPushResult> {
    const device: PushingDevice = {
      ...pushing,
      deviceCode: pushing.deviceCode ?? (await this.deviceCode(pushing.deviceId)),
    };
    let contiguous = await this.contiguousSeq(device.deviceId);
    const answered = new Set(
      (
        await this.db
          .select({ seq: syncCommands.seq })
          .from(syncCommands)
          .where(and(eq(syncCommands.deviceId, device.deviceId), gt(syncCommands.seq, contiguous)))
      ).map((row) => row.seq),
    );
    const advance = () => {
      while (answered.has(contiguous + 1)) {
        contiguous += 1;
      }
    };
    advance();

    const byId = new Map<string, SyncCommandResult>();
    const problems = new Map<string, number>();
    let firstProblemId: string | null = null;
    const waiting = new Set<string>();
    const sorted = [...commands].sort((a, b) => a.seq - b.seq);
    for (const command of sorted) {
      const stored = await this.stored(command.id);
      const isAfterReject = stored?.outcome === 'rejected' && hasHandedOutCash(command);
      if (stored && stored.outcome !== 'retry' && !isAfterReject) {
        byId.set(command.id, stored);
        continue;
      }
      const retry = (errorCode: string) => {
        if (command.aggregateId) {
          waiting.add(command.aggregateId);
        }
        byId.set(command.id, { id: command.id, outcome: 'retry', errorCode });
      };
      if (command.aggregateId && waiting.has(command.aggregateId)) {
        retry('SYNC_SEQ_GAP');
        continue;
      }
      if (command.seq > contiguous + 1) {
        retry('SYNC_SEQ_GAP');
        continue;
      }
      let applied: Applied;
      try {
        applied = await this.apply(device, command, {
          rejectedCode: isAfterReject ? (stored?.errorCode ?? null) : undefined,
        });
      } catch (error) {
        this.logger.error(
          `Command ${command.id} (${command.type}) failed`,
          error instanceof Error ? error.stack : String(error),
        );
        retry('INTERNAL_ERROR');
        continue;
      }
      try {
        await this.save(device, command, applied);
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        // Another command already holds this seq: the device numbered two commands alike.
        applied = { outcome: 'rejected', errorCode: 'SYNC_SEQ_CONFLICT', flags: [] };
      }
      byId.set(command.id, {
        id: command.id,
        outcome: applied.outcome,
        errorCode: applied.errorCode,
        documentCode: applied.documentCode ?? null,
      });
      const codes =
        applied.outcome === 'flagged'
          ? applied.flags.filter((code) => !isRefundFlagCode(code))
          : applied.outcome === 'rejected' && ALERTED_REJECTIONS.has(applied.errorCode ?? '')
            ? [applied.errorCode ?? '']
            : [];
      for (const code of codes) {
        problems.set(code, (problems.get(code) ?? 0) + 1);
        firstProblemId ??= command.id;
      }
      if (applied.outcome !== 'retry') {
        answered.add(command.seq);
        advance();
      }
    }

    await this.db.transaction(async (tx) => {
      await tx
        .insert(deviceSyncStates)
        .values({
          deviceId: device.deviceId,
          branchId: device.branchId,
          contiguousSeq: contiguous,
          lastPushAt: new Date(),
        })
        .onConflictDoUpdate({
          target: deviceSyncStates.deviceId,
          set: { contiguousSeq: contiguous, lastPushAt: new Date(), updatedAt: new Date() },
        });
      await this.sessions.promoteSynced(tx, device.deviceId, contiguous);
    });
    if (firstProblemId !== null) {
      await this.alertProblems(device, firstProblemId, problems);
    }
    return {
      results: commands.map(
        (command) =>
          byId.get(command.id) ?? { id: command.id, outcome: 'retry', errorCode: 'INTERNAL_ERROR' },
      ),
      contiguousSeq: contiguous,
    };
  }

  /**
   * "Lệnh đồng bộ lỗi" alert (04 "Thông báo", M7-07): one message per push that brought commands
   * flagged or refused for a broken format. Refund flags have their own alert (D-66, M7-15).
   */
  private async alertProblems(
    device: PushingDevice,
    firstProblemId: string,
    problems: ReadonlyMap<string, number>,
  ): Promise<void> {
    try {
      const branch = await this.branches.getById(device.branchId);
      await this.notifications.notify({
        kind: 'sync_flagged',
        branchId: device.branchId,
        dedupeKey: `sync-flagged:${firstProblemId}`,
        params: {
          branch: { code: branch.code, name: branch.name },
          deviceCode: device.deviceCode ?? '',
          codes: [...problems.entries()].map(([code, count]) => ({ code, count })),
        },
      });
    } catch (error) {
      this.logger.warn(`Could not alert about synced commands: ${String(error)}`);
    }
  }

  /**
   * Applies one command; throws only on a system error (the device tries again). `rejectedCode`
   * is set when a refund the server rejected comes back with its cash given (D-65).
   */
  private async apply(
    device: PushingDevice,
    command: SyncCommand,
    rerun: { rejectedCode: string | null | undefined },
  ): Promise<Applied> {
    if (!isSyncCommandType(command.type)) {
      return { outcome: 'rejected', errorCode: 'SYNC_UNKNOWN_COMMAND', flags: [] };
    }
    const parsed = SYNC_PAYLOAD_SCHEMAS[command.type].safeParse(command.payload);
    if (!parsed.success) {
      return { outcome: 'rejected', errorCode: 'VALIDATION_FAILED', flags: [] };
    }
    const payload: {
      actorUserId: string;
      approval: { approverUserId: string; reason: string } | null;
    } = parsed.data;
    const occurredAt = new Date(command.occurredAt);
    const receivedAt = new Date();
    const context: CommandContext = {
      mode: 'offline',
      branchId: device.branchId,
      deviceId: device.deviceId,
      actorUserId: payload.actorUserId,
      occurredAt,
      receivedAt,
      flags: [],
      ...(payload.approval ? { offlineApproval: payload.approval } : {}),
      ...(device.deviceCode ? { source: { deviceCode: device.deviceCode, seq: command.seq } } : {}),
    };
    if (occurredAt.getTime() - receivedAt.getTime() > CLOCK_SKEW_MS) {
      context.flags.push('SYNC_CLOCK_SKEW');
    }
    const base = BASE_PERMISSION[command.type];
    if (base) {
      await this.gate.authorize(context, base);
    }
    // D-62: a refund the device sent online and waits on is refused like an online request,
    // unless the device gave the cash after its push got no answer (D-65).
    const isOnline =
      'isOnline' in parsed.data &&
      parsed.data.isOnline &&
      !('cashHandedOut' in parsed.data && parsed.data.cashHandedOut);
    try {
      await this.run(context, command, command.type, rerun.rejectedCode);
    } catch (error) {
      if (isOnline && error instanceof AppError && error.status < 500) {
        // Nothing was written and the device has not given the cash: it rolls the refund back.
        return { outcome: 'rejected', errorCode: error.code, flags: [] };
      }
      if (error instanceof AppError && error.status < 500) {
        // The service could not apply it at all (unknown order…): kept in the log for review.
        return { outcome: 'flagged', errorCode: error.code, flags: [...context.flags, error.code] };
      }
      throw error;
    }
    const flags = [...context.flags];
    return {
      outcome: flags.length > 0 ? 'flagged' : 'accepted',
      errorCode: flags[0] ?? null,
      flags,
      documentCode: context.documentCode ?? null,
    };
  }

  private async run(
    context: CommandContext,
    command: SyncCommand,
    type: SyncCommandType,
    rejectedCode: string | null | undefined,
  ): Promise<void> {
    const aggregateId = command.aggregateId ?? '';
    const versions = {
      catalogVersion: command.catalogVersion ?? 0,
      calcVersion: command.calcVersion ?? CALC_VERSION,
    };
    const data = command.payload;
    switch (type) {
      case 'order.create': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.orders.create(context, { ...input, ...versions });
        return;
      }
      case 'order.update': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.orders.update(context, aggregateId, { ...input, ...versions });
        return;
      }
      case 'order.discount_item': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.adjustments.discountItem(context, aggregateId, input.itemId, input);
        return;
      }
      case 'order.discount_order':
        await this.adjustments.discountOrder(
          context,
          aggregateId,
          SYNC_PAYLOAD_SCHEMAS[type].parse(data),
        );
        return;
      case 'order.void_item': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.adjustments.voidItem(context, aggregateId, input.itemId, input);
        return;
      }
      case 'order.void':
        await this.adjustments.voidOrder(
          context,
          aggregateId,
          SYNC_PAYLOAD_SCHEMAS[type].parse(data),
        );
        return;
      case 'order.discard':
        await this.adjustments.discard(context, aggregateId);
        return;
      case 'payment.create': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.payments.take(context, aggregateId, input, {
          sessionId: input.cashSessionId,
          queueNumber: input.queueNumber,
        });
        return;
      }
      case 'order.refund': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.refunds.refund(context, aggregateId, input, {
          sessionId: input.cashSessionId,
          isOnline: input.isOnline && !input.cashHandedOut,
          deviceAmount: input.amount,
          ...(rejectedCode === undefined ? {} : { afterReject: { rejectedCode } }),
        });
        return;
      }
      case 'cash_session.open':
        await this.sessions.open(context, SYNC_PAYLOAD_SCHEMAS[type].parse(data));
        return;
      case 'cash_session.movement':
        await this.sessions.move(context, aggregateId, SYNC_PAYLOAD_SCHEMAS[type].parse(data));
        return;
      case 'cash_session.carry_over':
        await this.sessions.carryOver(context, aggregateId);
        return;
      case 'cash_session.close':
        await this.sessions.close(context, aggregateId, SYNC_PAYLOAD_SCHEMAS[type].parse(data));
        return;
      case 'order.print':
        await this.prints.recordPrint(context, aggregateId, SYNC_PAYLOAD_SCHEMAS[type].parse(data));
        return;
      case 'order.reprint':
        await this.prints.recordReprint(
          context,
          aggregateId,
          SYNC_PAYLOAD_SCHEMAS[type].parse(data),
        );
        return;
      case 'cash_drawer.open':
        await this.drawer.recordOpening(context, SYNC_PAYLOAD_SCHEMAS[type].parse(data));
        return;
      case 'staff.pin_failed': {
        const input = SYNC_PAYLOAD_SCHEMAS[type].parse(data);
        await this.credentials.recordOfflineFailures(input.userId, input.count, context.occurredAt);
        return;
      }
    }
  }

  private async save(device: PushingDevice, command: SyncCommand, applied: Applied): Promise<void> {
    const actor =
      typeof command.payload.actorUserId === 'string' ? command.payload.actorUserId : null;
    const values = {
      id: command.id,
      branchId: device.branchId,
      deviceId: device.deviceId,
      seq: command.seq,
      type: command.type,
      aggregateId: command.aggregateId,
      actorUserId: actor && /^[0-9a-f-]{36}$/i.test(actor) ? actor : null,
      occurredAt: new Date(command.occurredAt),
      catalogVersion: command.catalogVersion,
      calcVersion: command.calcVersion,
      payload: command.payload,
      outcome: applied.outcome,
      errorCode: applied.errorCode,
      flags: applied.flags,
      documentCode: applied.documentCode ?? null,
    };
    await this.db
      .insert(syncCommands)
      .values(values)
      .onConflictDoUpdate({
        target: syncCommands.id,
        set: {
          // The latest copy the device sent: a retried or rerun command may carry new flags.
          payload: command.payload,
          outcome: applied.outcome,
          errorCode: applied.errorCode,
          flags: applied.flags,
          documentCode: applied.documentCode ?? null,
          receivedAt: new Date(),
          updatedAt: new Date(),
        },
      });
  }

  private async stored(id: string): Promise<SyncCommandResult | null> {
    const [row] = await this.db
      .select({
        id: syncCommands.id,
        outcome: syncCommands.outcome,
        errorCode: syncCommands.errorCode,
        documentCode: syncCommands.documentCode,
      })
      .from(syncCommands)
      .where(eq(syncCommands.id, id));
    return row ?? null;
  }

  private async deviceCode(deviceId: string): Promise<string | undefined> {
    const [row] = await this.db
      .select({ code: devices.code })
      .from(devices)
      .where(eq(devices.id, deviceId));
    return row?.code;
  }

  private async contiguousSeq(deviceId: string): Promise<number> {
    const [row] = await this.db
      .select({ seq: deviceSyncStates.contiguousSeq })
      .from(deviceSyncStates)
      .where(eq(deviceSyncStates.deviceId, deviceId));
    return row?.seq ?? 0;
  }
}
