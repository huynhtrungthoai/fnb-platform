import { formatProvisionalCode, isDocumentCode } from '@fnb/contract';

import { db } from '../../lib/db';
import { setBranchRefundCode } from '../orders/branch-refunds';
import { setRefundCode } from '../payment/order-history';
import { loadShift, setMovementCode, setShiftCode } from '../shift/shift-store';
import { rememberCodes } from './received-codes';

import type { PosDatabase } from '../../lib/db';
import type { DocumentKind, SyncCommand, SyncCommandResult } from '@fnb/contract';

/**
 * The provisional code of a document made on this device (M3-41, D-58): shown and printed until
 * the server answers the real one. Null when the device code is not known yet.
 */
export function provisionalCode(
  kind: DocumentKind,
  deviceCode: string | null | undefined,
  seq: number,
): string | null {
  return deviceCode ? formatProvisionalCode(kind, deviceCode, seq) : null;
}

/** True once a code is the one the server gave (`PT-Q1-0012`), not a provisional one. */
export function isFinalCode(code: string | null | undefined): boolean {
  return isDocumentCode(code ?? '');
}

const idOf = (command: SyncCommand): string =>
  typeof command.payload.id === 'string' ? command.payload.id : '';

/**
 * Puts the codes the server gave in a push on what the device stored (M3-41): the session for
 * `cash_session.open`, the pay-in or pay-out for `cash_session.movement`, the refund kept on
 * its order for `order.refund`. The codes are also remembered by document id, in the same
 * transaction: a document the device stores after this push ran takes its code from there.
 */
export async function applyDocumentCodes(
  commands: readonly SyncCommand[],
  results: readonly SyncCommandResult[],
  database: PosDatabase = db,
): Promise<void> {
  const byId = new Map(commands.map((command) => [command.id, command]));
  const answered = results.flatMap((result) => {
    const command = byId.get(result.id);
    const code = result.documentCode ?? null;
    return command && code !== null ? [{ command, code }] : [];
  });
  if (answered.length === 0) {
    return;
  }
  await database.transaction('rw', database.kv, database.orders, async () => {
    await rememberCodes(
      answered.map(({ command, code }) => ({ id: idOf(command), code })),
      database,
    );
    for (const { command, code } of answered) {
      await applyCode(command, code, database);
    }
  });
  if (answered.some(({ command }) => command.type.startsWith('cash_session.'))) {
    await loadShift(database);
  }
}

async function applyCode(command: SyncCommand, code: string, database: PosDatabase) {
  switch (command.type) {
    case 'cash_session.open':
      await setShiftCode(idOf(command), code, database);
      break;
    case 'cash_session.movement':
      await setMovementCode(idOf(command), code, database);
      break;
    case 'order.refund':
      // On an order of this device, or of another device of the branch (M3-42).
      await setRefundCode(command.aggregateId ?? '', idOf(command), code, database);
      await setBranchRefundCode(idOf(command), code, database);
      break;
    default:
      break;
  }
}
