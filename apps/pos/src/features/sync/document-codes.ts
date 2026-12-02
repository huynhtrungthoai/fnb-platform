import { formatProvisionalCode, isDocumentCode } from '@fnb/contract';

import { db } from '../../lib/db';
import { setRefundCode } from '../payment/order-history';
import { setMovementCode, setShiftCode } from '../shift/shift-store';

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
 * its order for `order.refund`.
 */
export async function applyDocumentCodes(
  commands: readonly SyncCommand[],
  results: readonly SyncCommandResult[],
  database: PosDatabase = db,
): Promise<void> {
  const byId = new Map(commands.map((command) => [command.id, command]));
  for (const result of results) {
    const command = byId.get(result.id);
    const code = result.documentCode ?? null;
    if (!command || code === null) {
      continue;
    }
    switch (command.type) {
      case 'cash_session.open':
        await setShiftCode(idOf(command), code, database);
        break;
      case 'cash_session.movement':
        await setMovementCode(idOf(command), code, database);
        break;
      case 'order.refund':
        await setRefundCode(command.aggregateId ?? '', idOf(command), code, database);
        break;
      default:
        break;
    }
  }
}
