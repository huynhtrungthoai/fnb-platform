import { notePresetSchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateNotePresetInput,
  NotePreset,
  ReorderNotePresets,
  UpdateNotePreset,
} from '@fnb/contract';

/** Calls of the preset item notes (POS-03, D-55). */
export interface NotePresetsApi {
  list(signal?: AbortSignal): Promise<NotePreset[]>;
  create(input: CreateNotePresetInput): Promise<NotePreset>;
  update(id: string, input: UpdateNotePreset): Promise<NotePreset>;
  /** New order of every live preset; returns the whole list. */
  reorder(input: ReorderNotePresets): Promise<NotePreset[]>;
  remove(id: string): Promise<void>;
}

/** Binds the preset note calls to an HTTP client. */
export function createNotePresetsApi(http: HttpClient): NotePresetsApi {
  const path = (id: string) => `/note-presets/${encodeURIComponent(id)}`;
  return {
    list: (signal) => http.get('/note-presets', notePresetSchema.array(), signal ? { signal } : {}),
    create: (input) => http.post('/note-presets', notePresetSchema, { body: input }),
    update: (id, input) => http.patch(path(id), notePresetSchema, { body: input }),
    reorder: (input) => http.put('/note-presets/order', notePresetSchema.array(), { body: input }),
    remove: async (id) => {
      await http.delete(path(id), emptySchema);
    },
  };
}
