import { db } from '../../lib/db';
import { createStore } from '../../lib/store';
import { discardDraft, sendDraft } from '../orders/order-commands';
import { draftOrderSchema } from './draft-schema';
import { createDraft, draftStore, isDraftEmpty } from './draft-store';

import type { PosDatabase } from '../../lib/db';
import type { OrderCommandContext } from '../orders/order-commands';
import type { DraftOrder } from './draft-schema';

/** Parked drafts, newest first (POS-05). */
export const parkedStore = createStore<DraftOrder[]>([]);

/** Reads the parked drafts; damaged rows are skipped. */
export async function loadParked(database: PosDatabase = db): Promise<DraftOrder[]> {
  const rows = await database.drafts.orderBy('updatedAt').reverse().toArray();
  const drafts = rows.flatMap((row) => {
    const parsed = draftOrderSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  parkedStore.set(drafts);
  return drafts;
}

/**
 * Parks the order on screen (POS-05): it is sent to the server so it is not lost, kept on the
 * device, and an empty order of the same type takes its place.
 */
export async function parkDraft(
  context: OrderCommandContext,
  database: PosDatabase = db,
): Promise<DraftOrder | null> {
  const draft = draftStore.get();
  if (isDraftEmpty(draft)) {
    return null;
  }
  const sent = await sendDraft(draft, context);
  await database.drafts.put(sent);
  draftStore.set(createDraft(draft.orderType));
  await loadParked(database);
  return sent;
}

/** Brings a parked draft back on screen; the order on screen is parked first if not empty. */
export async function resumeDraft(
  id: string,
  context: OrderCommandContext,
  database: PosDatabase = db,
): Promise<boolean> {
  const parsed = draftOrderSchema.safeParse(await database.drafts.get(id));
  if (!parsed.success) {
    return false;
  }
  await parkDraft(context, database);
  await database.drafts.delete(id);
  draftStore.set(parsed.data);
  await loadParked(database);
  return true;
}

/** Throws a parked draft away (D-49: no permission beyond selling). */
export async function discardParked(
  id: string,
  context: OrderCommandContext,
  database: PosDatabase = db,
): Promise<void> {
  const parsed = draftOrderSchema.safeParse(await database.drafts.get(id));
  if (parsed.success) {
    await discardDraft(parsed.data, context);
  }
  await database.drafts.delete(id);
  await loadParked(database);
}
