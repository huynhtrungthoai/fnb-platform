import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';

/**
 * Longest preset note: presets are written into the free-text item note (200 characters,
 * `ORDER_NOTE_MAX_LENGTH`), so several still fit together.
 */
export const NOTE_PRESET_MAX = 40;

const presetName = localizedTextSchema.refine(
  (value) => value.vi.length <= NOTE_PRESET_MAX && (value.en?.length ?? 0) <= NOTE_PRESET_MAX,
  { error: 'too_long' },
);

/** A preset item note such as "ít cay" (POS-03, D-55), shared by every branch. */
export const notePresetSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  updatedAt: z.iso.datetime(),
});

/** A preset item note. */
export type NotePreset = z.infer<typeof notePresetSchema>;

/** Body of `POST /note-presets`; new presets go last. */
export const createNotePresetSchema = z.object({
  name: presetName,
  isActive: z.boolean().default(true),
});

/** Body of `POST /note-presets`. */
export type CreateNotePreset = z.infer<typeof createNotePresetSchema>;
/** Body of `POST /note-presets` before parsing. */
export type CreateNotePresetInput = z.input<typeof createNotePresetSchema>;

/** Body of `PATCH /note-presets/:id`; `isActive: false` hides it from POS. */
export const updateNotePresetSchema = z
  .object({ name: presetName, isActive: z.boolean() })
  .partial();

/** Body of `PATCH /note-presets/:id`. */
export type UpdateNotePreset = z.infer<typeof updateNotePresetSchema>;

/** Body of `PUT /note-presets/order`: every live preset, in the new order. */
export const reorderNotePresetsSchema = z.object({ presetIds: z.array(z.uuid()).max(200) });

/** Body of `PUT /note-presets/order`. */
export type ReorderNotePresets = z.infer<typeof reorderNotePresetsSchema>;

/** A preset as the POS snapshot carries it: active ones only, in display order. */
export const snapshotNotePresetSchema = z.object({ id: z.uuid(), name: localizedTextSchema });

/** A preset in the POS snapshot. */
export type SnapshotNotePreset = z.infer<typeof snapshotNotePresetSchema>;
