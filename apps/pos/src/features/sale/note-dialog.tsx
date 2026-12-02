import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ORDER_NOTE_MAX_LENGTH } from '@fnb/contract';
import { Button, Dialog, Input } from '@fnb/ui-pos';

export interface NoteDialogProps {
  open: boolean;
  title: string;
  initial: string | null;
  onClose: () => void;
  onSave: (note: string | null) => void;
}

/** Types a note for a line or the order (POS-03). */
export function NoteDialog({ open, title, initial, onClose, onSave }: NoteDialogProps) {
  const { t } = useTranslation('pos');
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
      <Input
        label={t('sale.note')}
        value={note}
        maxLength={ORDER_NOTE_MAX_LENGTH}
        onChange={setNote}
        autoFocus
      />
    </Dialog>
  );
}
