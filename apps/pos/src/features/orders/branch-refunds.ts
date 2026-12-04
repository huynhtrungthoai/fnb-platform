import { z } from 'zod';

import { db } from '../../lib/db';
import { localRefundSchema } from '../payment/order-history';

import type { PosDatabase } from '../../lib/db';

const KEY = 'branch-refunds';
/** Refunds of other devices' orders kept on the device; older ones belong to closed shifts. */
const MAX_REFUNDS = 200;

/**
 * A refund this device gave on an order paid on another device of the branch (M3-42, D-60).
 * The order is not stored on the device, but the cash left this device's drawer: the shift
 * summary needs the refund.
 */
export const branchRefundSchema = z.object({
  orderId: z.string(),
  invoiceNumber: z.string(),
  refund: localRefundSchema,
});

/** A refund of another device's order given on this device. */
export type BranchRefund = z.infer<typeof branchRefundSchema>;

/** Refunds of other devices' orders given on this device, oldest first. */
export async function listBranchRefunds(database: PosDatabase = db): Promise<BranchRefund[]> {
  const parsed = z.array(z.unknown()).safeParse((await database.kv.get(KEY))?.value);
  return (parsed.success ? parsed.data : []).flatMap((row) => {
    const item = branchRefundSchema.safeParse(row);
    return item.success ? [item.data] : [];
  });
}

async function writeBranchRefunds(rows: readonly BranchRefund[], database: PosDatabase) {
  await database.kv.put({ key: KEY, value: rows.slice(-MAX_REFUNDS) });
}

/** Keeps a refund of another device's order. Run inside a `rw` transaction on `kv`. */
export async function addBranchRefund(row: BranchRefund, database: PosDatabase = db) {
  await writeBranchRefunds([...(await listBranchRefunds(database)), row], database);
}

/** Forgets a refund the server did not record. */
export async function removeBranchRefund(refundId: string, database: PosDatabase = db) {
  await database.transaction('rw', database.kv, async () => {
    const rows = await listBranchRefunds(database);
    await writeBranchRefunds(
      rows.filter((row) => row.refund.id !== refundId),
      database,
    );
  });
}

/** Gives a refund of another device's order the code the server answered (M3-41). */
export async function setBranchRefundCode(
  refundId: string,
  code: string,
  database: PosDatabase = db,
): Promise<void> {
  const rows = await listBranchRefunds(database);
  if (!rows.some((row) => row.refund.id === refundId)) {
    return;
  }
  await writeBranchRefunds(
    rows.map((row) =>
      row.refund.id === refundId ? { ...row, refund: { ...row.refund, code } } : row,
    ),
    database,
  );
}
