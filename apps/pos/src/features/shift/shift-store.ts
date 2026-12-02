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
});

/** A pay-in or pay-out. */
export type ShiftMovement = z.infer<typeof shiftMovementSchema>;

/**
 * The cashier session of this device as the device knows it (14 "Luồng trên POS"). The id is
 * made on the device so the shift opens offline (`cash_session.open`).
 */
export const localShiftSchema = z.object({
  id: z.string(),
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

/** Reads the session kept on the device. */
export async function loadShift(database: PosDatabase = db): Promise<LocalShift | null> {
  const parsed = localShiftSchema.safeParse((await database.kv.get(KEY))?.value);
  const shift = parsed.success ? parsed.data : null;
  shiftStore.set(shift);
  return shift;
}

/** Keeps the session on the device. */
export async function saveShift(shift: LocalShift, database: PosDatabase = db): Promise<void> {
  await database.kv.put({ key: KEY, value: shift });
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
  if (id === null || (current?.id === id && current.status === 'open')) {
    return;
  }
  if (current?.id === id) {
    return;
  }
  await saveShift(
    {
      id,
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
