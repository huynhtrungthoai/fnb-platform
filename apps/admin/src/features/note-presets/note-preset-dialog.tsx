import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { useCreateNotePreset, useUpdateNotePreset } from '@fnb/api-client';
import { NOTE_PRESET_MAX, localizedTextSchema } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import { Button, Dialog, LocalizedInput, Switch, toast } from '@fnb/ui-web';

import { useApiErrorMessage, useFieldErrorMessage } from '../../lib/form-errors';

import type { NotePreset } from '@fnb/contract';

const formSchema = z.object({
  name: localizedTextSchema.refine(
    (value) => value.vi.length <= NOTE_PRESET_MAX && (value.en?.length ?? 0) <= NOTE_PRESET_MAX,
    { error: 'tooLong' },
  ),
  isActive: z.boolean(),
});

type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

export interface NotePresetDialogProps {
  /** The preset being edited; null adds a new one. */
  preset: NotePreset | null;
  onClose: () => void;
}

/** Add or edit one preset note: name in both languages (40 section 4), shown on POS or not. */
export function NotePresetDialog({ preset, onClose }: NotePresetDialogProps) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const fieldError = useFieldErrorMessage();
  const create = useCreateNotePreset();
  const update = useUpdateNotePreset();
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    values: { name: preset?.name ?? { vi: '' }, isActive: preset?.isActive ?? true },
  });
  const isSaving = create.isPending || update.isPending;

  const submit = form.handleSubmit(async (output) => {
    try {
      const saved = preset
        ? await update.mutateAsync({ id: preset.id, input: output })
        : await create.mutateAsync(output);
      const name = localize(saved.name, locale);
      toast({
        tone: 'success',
        message: preset
          ? t('notePresets.toast.saved', { name })
          : t('notePresets.toast.created', { name }),
      });
      onClose();
    } catch (error) {
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    }
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        preset
          ? t('notePresets.dialog.editTitle', { name: localize(preset.name, locale) })
          : t('notePresets.dialog.createTitle')
      }
      description={t('notePresets.dialog.description', { max: NOTE_PRESET_MAX })}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            loading={isSaving}
            onClick={() => {
              void submit();
            }}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <LocalizedInput
              label={t('notePresets.dialog.name')}
              value={field.value}
              onChange={field.onChange}
              error={fieldError(fieldState.error, {
                tooLong: t('notePresets.dialog.tooLong', { max: NOTE_PRESET_MAX }),
              })}
            />
          )}
        />
        <Controller
          control={form.control}
          name="isActive"
          render={({ field }) => (
            <Switch
              label={t('notePresets.dialog.active')}
              description={t('notePresets.dialog.activeHint')}
              checked={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </form>
    </Dialog>
  );
}
