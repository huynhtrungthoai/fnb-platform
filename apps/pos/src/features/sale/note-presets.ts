import { ORDER_NOTE_MAX_LENGTH } from '@fnb/contract';

/** Separator between the parts of an item note: presets and free text. */
const SEPARATOR = ', ';

function partsOf(note: string | null): string[] {
  return (note ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Turns a preset note on or off inside an item note (POS-03, D-55). Presets are written into the
 * note itself, in Vietnamese like every kitchen text (D-39), so the bill, the kitchen ticket and
 * the server need nothing new; free text typed by the cashier stays where it is. A preset that
 * would push the note past `ORDER_NOTE_MAX_LENGTH` is not added.
 */
export function toggleNotePreset(note: string | null, preset: string): string | null {
  const parts = partsOf(note);
  const wanted = preset.trim();
  const isOn = parts.some(
    (part) => part.toLocaleLowerCase('vi') === wanted.toLocaleLowerCase('vi'),
  );
  const next = isOn
    ? parts.filter((part) => part.toLocaleLowerCase('vi') !== wanted.toLocaleLowerCase('vi'))
    : [...parts, wanted];
  const text = next.join(SEPARATOR);
  if (text.length > ORDER_NOTE_MAX_LENGTH) {
    return note;
  }
  return text === '' ? null : text;
}

/** The presets already in a note, to show their chips as chosen. */
export function chosenNotePresets(
  note: string | null,
  presets: readonly { id: string; name: { vi: string } }[],
): string[] {
  const parts = new Set(partsOf(note).map((part) => part.toLocaleLowerCase('vi')));
  return presets
    .filter((preset) => parts.has(preset.name.vi.trim().toLocaleLowerCase('vi')))
    .map((preset) => preset.id);
}
