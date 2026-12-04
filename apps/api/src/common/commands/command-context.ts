import { formatProvisionalCode } from '@fnb/contract';

import { AppError } from '../errors/app-error.js';

import type { AuthContext } from '../decorators/access.decorators.js';
import type { DocumentKind, ErrorCode } from '@fnb/contract';

/** An approval given offline on the device: the approver picked their name and typed their PIN. */
export interface OfflineApproval {
  approverUserId: string;
  reason: string;
}

/**
 * Who changes POS data, where and how (12, 04 "Quy tắc khi đồng bộ"). The same service code runs
 * for an online request and for a command pushed through `/sync/push`:
 *  - `online`: a problem is an error; nothing is written and the POS fixes it and retries;
 *  - `offline`: the sale already happened, so a data problem is recorded in `flags` and the
 *    change is still applied; the control report shows it (RPT-34).
 */
export interface CommandContext {
  mode: 'online' | 'offline';
  branchId: string;
  /** Device the change was made on; null for a caller without a device session. */
  deviceId: string | null;
  /** Staff member who made the change. */
  actorUserId: string;
  /** When it happened: the device clock offline, the server clock online. */
  occurredAt: Date;
  /** When the server got it. */
  receivedAt: Date;
  /** Codes of the data problems accepted on an offline command. */
  flags: ErrorCode[];
  /** Online caller: access and the approval the guard already spent. */
  auth?: AuthContext;
  /** Online: approval token sent in `X-Approval-Token`, for a limit the service checks itself. */
  approvalToken?: string;
  /** Offline: the approval given on the device. */
  offlineApproval?: OfflineApproval;
  /**
   * Offline: the pushing device's code and the command's outbox number, from which the device
   * built the provisional code it showed (M3-41, `formatProvisionalCode`).
   */
  source?: { deviceCode: string; seq: number };
  /** Set by the service when the command made a document with a code (M3-41). */
  documentCode?: string;
  /**
   * Signals to send once the change is committed (realtime events, M4-08): sent earlier, a
   * screen reloading at once would not see the change yet. `OrdersService.publish` runs them.
   */
  afterCommit?: (() => void)[];
}

/** Queues a signal to send once the command's transaction is committed. */
export function afterCommit(context: CommandContext, signal: () => void): void {
  context.afterCommit = [...(context.afterCommit ?? []), signal];
}

/** Sends the queued signals of a committed command, once. */
export function flushAfterCommit(context: CommandContext): void {
  const signals = context.afterCommit ?? [];
  context.afterCommit = [];
  for (const signal of signals) {
    signal();
  }
}

/** The provisional code the device showed for a document made by an offline command. */
export function provisionalCodeOf(context: CommandContext, kind: DocumentKind): string | null {
  return context.source
    ? formatProvisionalCode(kind, context.source.deviceCode, context.source.seq)
    : null;
}

/** Context of an online request made by a signed-in caller. */
export function onlineContext(
  auth: AuthContext,
  branchId: string,
  options: { approvalToken?: string; now?: Date } = {},
): CommandContext {
  const now = options.now ?? new Date();
  return {
    mode: 'online',
    branchId,
    deviceId: auth.deviceId ?? null,
    actorUserId: auth.userId,
    occurredAt: now,
    receivedAt: now,
    flags: [],
    auth,
    ...(options.approvalToken ? { approvalToken: options.approvalToken } : {}),
  };
}

/**
 * A data problem: online it stops the change; offline it is recorded and the change goes on.
 * Use only for problems an offline sale must survive (prices, sold-out, permissions…).
 */
export function violation(context: CommandContext, error: AppError): void {
  if (context.mode === 'online') {
    throw error;
  }
  if (!context.flags.includes(error.code)) {
    context.flags.push(error.code);
  }
}

/** The device of the context; `403 DEVICE_SESSION_REQUIRED` for a caller without one. */
export function requireDevice(context: CommandContext): string {
  if (!context.deviceId) {
    throw new AppError('DEVICE_SESSION_REQUIRED', 'This needs a staff session on a POS device');
  }
  return context.deviceId;
}
