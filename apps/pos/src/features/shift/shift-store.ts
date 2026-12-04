import { z } from 'zod';

import { db } from '../../lib/db';
import { createStore } from '../../lib/store';

import type { PosDatabase } from '../../lib/db';
import type { SyncSnapshot } from '@fnb/contract';

/** A pay-in or pay-out of the drawer (CASH-04). */
export const shiftMovementSchema = z.object({
  id: z.string(),
  kind: z.enum(['pay_in', 'pay_out']),
  amount: z.number().int(),
  reason: z.string(),
  at: z.string(),
  byName: z.string(),
  approverUserId: z.string().nullable(),
  /** `NT-…`/`RT-…`: provisional until the server answers its code (M3-41). */
  code: z.string().nullable().default(null),
});

/** A pay-in or pay-out. */
export type ShiftMovement = z.infer<typeof shiftMovementSchema>;

/**
 * The cashier session of this device as the device knows it (14 "Luồng trên POS"). The id is
 * made on the device so the shift opens offline (`cash_session.open`).
 */
export const localShiftSchema = z.object({
  id: z.string(),
  /** `CA-…`: provisional until the server answers its code (M3-41). */
  code: z.string().nullable().default(null),
  status: z.enum(['open', 'closed']),
  openedAt: z.string(),
  openedBy: z.string(),
  openedByName: z.string(),
  /** Null for a session opened elsewhere and taken from the snapshot: the amount is unknown. */
  openingFloat: z.number().int().nullable(),
  movements: z.array(shiftMovementSchema),
  closedAt: z.string().nullable(),
  countedAmount: z.number().int().nullable(),
  note: z.string().nullable(),
});

/** The cashier session of this device. */
export type LocalShift = z.infer<typeof localShiftSchema>;

const KEY = 'cash-shift';

/** The open (or last closed) session of the device; null before the first one. */
export const shiftStore = createStore<LocalShift | null>(null);

/** The session kept on the device, without touching `shiftStore`. */
export async function readShift(database: PosDatabase = db): Promise<LocalShift | null> {
  const parsed = localShiftSchema.safeParse((await database.kv.get(KEY))?.value);
  return parsed.success ? parsed.data : null;
}

/** Reads the session kept on the device. */
export async function loadShift(database: PosDatabase = db): Promise<LocalShift | null> {
  const shift = await readShift(database);
  shiftStore.set(shift);
  return shift;
}

/**
 * Writes the session without touching `shiftStore`: for use inside a Dexie transaction, where a
 * store listener would run its own queries in the transaction (M3-41).
 */
export async function writeShift(shift: LocalShift, database: PosDatabase = db): Promise<void> {
  await database.kv.put({ key: KEY, value: shift });
}

/** Keeps the session on the device. */
export async function saveShift(shift: LocalShift, database: PosDatabase = db): Promise<void> {
  await writeShift(shift, database);
  shiftStore.set(shift);
}

/**
 * The open session the server knows for this device (snapshot) wins over the device's own
 * record, for a device whose data was wiped while a session was open.
 */
export async function adoptShiftFromSnapshot(
  snapshot: SyncSnapshot | null,
  database: PosDatabase = db,
): Promise<void> {
  const id = snapshot?.cashSessionId ?? null;
  const current = shiftStore.get();
  if (id === null) {
    return;
  }
  if (current?.id === id) {
    // The snapshot also brings the code of a session opened offline (M3-41).
    const code = snapshot?.cashSessionCode ?? null;
    if (code !== null && current.code !== code) {
      await saveShift({ ...current, code }, database);
    }
    return;
  }
  await saveShift(
    {
      id,
      code: snapshot?.cashSessionCode ?? null,
      status: 'open',
      openedAt: snapshot?.generatedAt ?? new Date().toISOString(),
      openedBy: '',
      openedByName: '',
      openingFloat: null,
      movements: [],
      closedAt: null,
      countedAmount: null,
      note: null,
    },
    database,
  );
}

/** The session money can be taken in, or null (12: "Phải có ca thu ngân đang mở"). */
export function openShift(shift: LocalShift | null): LocalShift | null {
  return shift?.status === 'open' ? shift : null;
}

/**
 * Gives the session its code once the server answers it (M3-41). Writes only: the caller runs it
 * in a transaction and reloads `shiftStore` after (`loadShift`).
 */
export async function setShiftCode(
  id: string,
  code: string,
  database: PosDatabase = db,
): Promise<void> {
  const shift = await readShift(database);
  if (shift?.id === id && shift.code !== code) {
    await writeShift({ ...shift, code }, database);
  }
}

/** Gives a pay-in or pay-out its code once the server answers it (M3-41). Writes only. */
export async function setMovementCode(
  movementId: string,
  code: string,
  database: PosDatabase = db,
): Promise<void> {
  const shift = await readShift(database);
  if (!shift?.movements.some((movement) => movement.id === movementId)) {
    return;
  }
  await writeShift(
    {
      ...shift,
      movements: shift.movements.map((movement) =>
        movement.id === movementId ? { ...movement, code } : movement,
      ),
    },
    database,
  );
}
