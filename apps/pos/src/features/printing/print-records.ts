import { uuidv7 } from '@fnb/utils';

import { syncEngine } from '../sync/sync-engine';

import type { SyncEngine } from '../sync/sync-engine';
import type { PrintKind } from '@fnb/contract';

/** Who printed, and the approver when someone approved on the spot (06 section 6). */
export interface PrintActor {
  actorUserId: string;
  approval?: { approverUserId: string; reason: string } | null;
}

/**
 * D-53: the device prints by itself, then tells the server through the outbox so the order
 * history and the audit log show it, online or not. Each record gets its own id, so a command
 * sent twice is recorded once.
 */
export async function recordOrderPrint(
  orderId: string,
  kind: PrintKind,
  openedDrawer: boolean,
  actor: PrintActor,
  engine: SyncEngine = syncEngine,
): Promise<void> {
  await engine.enqueue('order.print', orderId, {
    id: uuidv7(),
    kind,
    openedDrawer,
    actorUserId: actor.actorUserId,
    approval: actor.approval ?? null,
  });
}

/** A reprinted bill (PRINT-24): `order.reprint`, with the approver if one was needed. */
export async function recordReprint(
  orderId: string,
  reprintCount: number,
  actor: PrintActor,
  engine: SyncEngine = syncEngine,
): Promise<void> {
  await engine.enqueue('order.reprint', orderId, {
    id: uuidv7(),
    reprintCount,
    actorUserId: actor.actorUserId,
    approval: actor.approval ?? null,
  });
}

/** The drawer opened without a sale (PRINT-07): `order.open_drawer`, with a reason. */
export async function recordDrawerOpening(
  reason: string,
  cashSessionId: string | null,
  actor: PrintActor,
  engine: SyncEngine = syncEngine,
): Promise<void> {
  await engine.enqueue('cash_drawer.open', null, {
    id: uuidv7(),
    reason,
    cashSessionId,
    actorUserId: actor.actorUserId,
    approval: actor.approval ?? null,
  });
}
