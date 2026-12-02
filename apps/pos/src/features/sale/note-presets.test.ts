import { describe, expect, it } from 'vitest';

import { chosenNotePresets, toggleNotePreset } from './note-presets';

const PRESETS = [
  { id: 'a', name: { vi: 'Ít cay' } },
  { id: 'b', name: { vi: 'Không hành' } },
];

describe('preset notes (POS-03, D-55)', () => {
  it('adds and removes a preset next to the free text', () => {
    const withPreset = toggleNotePreset('nướng kỹ', 'Ít cay');
    expect(withPreset).toBe('nướng kỹ, Ít cay');
    expect(chosenNotePresets(withPreset, PRESETS)).toEqual(['a']);
    expect(toggleNotePreset(withPreset, 'ít cay')).toBe('nướng kỹ');
    expect(toggleNotePreset('Ít cay', 'Ít cay')).toBeNull();
  });

  it('never makes a note longer than an item note may be', () => {
    const long = 'x'.repeat(195);
    expect(toggleNotePreset(long, 'Không hành')).toBe(long);
  });
});
