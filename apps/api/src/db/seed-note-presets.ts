import { count } from 'drizzle-orm';

import { notePresets } from '../modules/catalog/schema.js';

import type { Database } from './database.js';
import type { LocalizedText } from '@fnb/contract';

/** Preset item notes a new installation starts with (D-55); the owner edits them on Admin. */
export const DEFAULT_NOTE_PRESETS: readonly LocalizedText[] = [
  { vi: 'Ít cay', en: 'Less spicy' },
  { vi: 'Không cay', en: 'Not spicy' },
  { vi: 'Không hành', en: 'No onion' },
  { vi: 'Ít đá', en: 'Less ice' },
  { vi: 'Không đá', en: 'No ice' },
  { vi: 'Ít ngọt', en: 'Less sweet' },
];

/** Adds the default presets once: skipped as soon as the table has ever had a row. */
export async function seedNotePresets(db: Database): Promise<void> {
  const [row] = await db.select({ total: count() }).from(notePresets);
  if ((row?.total ?? 0) > 0) {
    return;
  }
  await db
    .insert(notePresets)
    .values(DEFAULT_NOTE_PRESETS.map((name, index) => ({ name, sortOrder: index })));
}
