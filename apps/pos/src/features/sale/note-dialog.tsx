import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ORDER_NOTE_MAX_LENGTH } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import { Button, ChipGroup, Dialog, Input } from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { snapshotStore } from '../sync/snapshot-store';
import { chosenNotePresets, toggleNotePreset } from './note-presets';

export interface NoteDialogProps {
  open: boolean;
  title: string;
  initial: string | null;
  onClose: () => void;
  onSave: (note: string | null) => void;
}

/** Types a note for a line or the order (POS-03). */
export function NoteDialog({ open, title, initial, onClose, onSave }: NoteDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const presets = useStore(snapshotStore)?.menu.notePresets ?? [];
  const [note, setNote] = useState(initial ?? '');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{t('sale.cancel')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              onSave(note.trim() === '' ? null : note.trim());
            }}
          >
            {t('sale.saveNote')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ChipGroup
          label={t('picker.notePresets')}
          options={presets.map((preset) => ({
            value: preset.id,
            label: localize(preset.name, locale),
          }))}
          selected={chosenNotePresets(note, presets)}
          onToggle={(id) => {
            const preset = presets.find((item) => item.id === id);
            if (preset) {
              setNote((current) => toggleNotePreset(current, preset.name.vi) ?? '');
            }
          }}
        />
        <Input
          label={t('sale.note')}
          value={note}
          maxLength={ORDER_NOTE_MAX_LENGTH}
          onChange={setNote}
          autoFocus
        />
      </div>
    </Dialog>
  );
}
