import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { useDeleteModifierGroup, useModifierGroup, useSaveModifierGroup } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DangerButton,
  IconButton,
  Input,
  LocalizedInput,
  Switch,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage, useFieldErrorMessage } from '../../lib/form-errors';
import {
  modifierGroupFormSchema,
  modifierGroupFormValues,
  modifierGroupInput,
} from './modifier-group-form';
import { ModifierOptionsEditor } from './modifier-options-editor';

import type { ModifierGroupFormInput, ModifierGroupFormOutput } from './modifier-group-form';
import type { ModifierGroup } from '@fnb/contract';

export interface ModifierGroupPanelProps {
  /** The group being edited; null adds a new one. */
  group: ModifierGroup | null;
  onClose: () => void;
  /** After a save; the id of the saved group. */
  onSaved: (id: string) => void;
  /** Opens a product that offers the group (MENU-25). */
  onOpenProduct: (id: string) => void;
}

/** TD2 side panel: one modifier group with its rules and options; delete when unused. */
export function ModifierGroupPanel({
  group,
  onClose,
  onSaved,
  onOpenProduct,
}: ModifierGroupPanelProps) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const fieldError = useFieldErrorMessage();
  const canManage = usePermission('menu.manage');
  const detail = useModifierGroup(group?.id ?? null);
  const save = useSaveModifierGroup();
  const remove = useDeleteModifierGroup();
  const [isConfirmOpen, setConfirmOpen] = useState(false);

  const form = useForm<ModifierGroupFormInput, unknown, ModifierGroupFormOutput>({
    resolver: zodResolver(modifierGroupFormSchema),
    // Loaded once: a menu refresh while editing must not overwrite what is being typed.
    defaultValues: modifierGroupFormValues(group),
  });
  const allowRepeat = useWatch({ control: form.control, name: 'allowRepeat' });
  const minSelect = useWatch({ control: form.control, name: 'minSelect' });
  const isRequired = Number(minSelect) >= 1;

  const customErrors = {
    count: t('modifierGroups.errors.count'),
    above_max: t('modifierGroups.errors.aboveMax'),
    above_options: t('modifierGroups.errors.aboveOptions'),
    too_many_defaults: t('modifierGroups.errors.tooManyDefaults'),
    noOptions: t('modifierGroups.errors.noOptions'),
  };
  const modifiersError = form.formState.errors.modifiers;
  const optionsError = fieldError(
    modifiersError?.root ??
      (modifiersError?.message ? { type: 'custom', message: modifiersError.message } : undefined),
    customErrors,
  );

  const submit = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync({
        id: group?.id ?? null,
        input: modifierGroupInput(values),
      });
      const name = localize(saved.name, locale);
      toast({
        tone: 'success',
        message: group
          ? t('modifierGroups.toast.saved', { name })
          : t('modifierGroups.toast.created', { name }),
      });
      onSaved(saved.id);
    } catch (error) {
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    }
  });

  const confirmDelete = () => {
    if (!group) {
      return;
    }
    remove.mutate(group.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast({
          tone: 'success',
          message: t('modifierGroups.toast.deleted', { name: localize(group.name, locale) }),
        });
        onClose();
      },
      onError: (error) => {
        setConfirmOpen(false);
        toast({ tone: 'danger', message: apiErrorMessage(error) });
      },
    });
  };

  const title = group ? localize(group.name, locale) : t('modifierGroups.panel.createTitle');
  const usedBy = detail.data?.usedBy ?? [];

  return (
    <Card padding="none" className="w-full min-w-0 shadow-md lg:flex-3">
      <form noValidate onSubmit={(event) => void submit(event)} aria-label={title}>
        <div className="border-border flex flex-wrap items-center gap-2 border-b px-5 py-4">
          <h2 className="text-text grow text-lg font-bold">{title}</h2>
          {group ? (
            <Badge tone="info" icon="info">
              {t('modifierGroups.usedBy', { total: group.usedByCount })}
            </Badge>
          ) : null}
          <IconButton icon="x" label={t('modifierGroups.panel.close')} onClick={onClose} />
        </div>
        <fieldset disabled={!canManage} className="flex min-w-0 flex-col gap-5 px-5 py-5">
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <LocalizedInput
                label={t('modifierGroups.panel.name')}
                value={field.value}
                onChange={field.onChange}
                error={fieldError(fieldState.error)}
              />
            )}
          />
          <div className="flex flex-wrap items-start gap-4">
            <Switch
              className="min-h-control"
              checked={isRequired}
              onChange={(checked) => {
                // Required means at least one pick (11): the switch sets the minimum.
                form.setValue('minSelect', checked ? '1' : '0', {
                  shouldDirty: true,
                  shouldValidate: form.formState.isSubmitted,
                });
              }}
              label={t('modifierGroups.panel.required')}
              disabled={!canManage}
            />
            <Controller
              control={form.control}
              name="minSelect"
              render={({ field, fieldState }) => (
                <Input
                  className="w-32"
                  label={t('modifierGroups.panel.minSelect')}
                  value={field.value}
                  onChange={field.onChange}
                  inputMode="numeric"
                  error={fieldError(fieldState.error, customErrors)}
                />
              )}
            />
            <Controller
              control={form.control}
              name="maxSelect"
              render={({ field, fieldState }) => (
                <Input
                  className="w-32"
                  label={t('modifierGroups.panel.maxSelect')}
                  value={field.value}
                  onChange={field.onChange}
                  inputMode="numeric"
                  error={fieldError(fieldState.error, customErrors)}
                />
              )}
            />
          </div>
          <div className="flex flex-wrap items-start gap-4">
            <Controller
              control={form.control}
              name="allowRepeat"
              render={({ field }) => (
                <Switch
                  className="min-h-control"
                  checked={field.value}
                  onChange={field.onChange}
                  label={t('modifierGroups.panel.allowRepeat')}
                  description={t('modifierGroups.panel.allowRepeatHint')}
                  disabled={!canManage}
                />
              )}
            />
            {allowRepeat ? (
              <Controller
                control={form.control}
                name="maxRepeat"
                render={({ field, fieldState }) => (
                  <Input
                    className="w-32"
                    label={t('modifierGroups.panel.maxRepeat')}
                    value={field.value}
                    onChange={field.onChange}
                    inputMode="numeric"
                    hint={t('modifierGroups.panel.maxRepeatHint')}
                    error={fieldError(fieldState.error, customErrors)}
                  />
                )}
              />
            ) : null}
          </div>
          <section className="flex flex-col gap-2" aria-label={t('modifierGroups.panel.options')}>
            <h3 className="text-text text-base font-semibold">
              {t('modifierGroups.panel.options')}
            </h3>
            <ModifierOptionsEditor control={form.control} disabled={!canManage} />
            {optionsError ? <p className="text-danger-text text-sm">{optionsError}</p> : null}
            <p className="text-text-muted text-xs">{t('modifierGroups.panel.optionsHint')}</p>
          </section>
          {group ? (
            <section
              className="flex flex-col gap-2"
              aria-label={t('modifierGroups.panel.usedByTitle')}
            >
              <h3 className="text-text text-base font-semibold">
                {t('modifierGroups.panel.usedByTitle')}
              </h3>
              {usedBy.length === 0 ? (
                <p className="text-text-muted text-sm">{t('modifierGroups.panel.unused')}</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {usedBy.map((product) => (
                    <li key={product.id}>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          onOpenProduct(product.id);
                        }}
                      >
                        {localize(product.name, locale)}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </fieldset>
        {canManage ? (
          <div className="border-border bg-bg-subtle flex flex-wrap items-center gap-2 rounded-b-lg border-t px-5 py-4">
            {group ? (
              <DangerButton
                type="button"
                icon="trash"
                onClick={() => {
                  setConfirmOpen(true);
                }}
              >
                {t('modifierGroups.panel.delete')}
              </DangerButton>
            ) : null}
            <span className="grow" />
            <Button type="button" onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={save.isPending}>
              {t('modifierGroups.panel.save')}
            </Button>
          </div>
        ) : null}
      </form>
      {group ? (
        <ConfirmDialog
          open={isConfirmOpen}
          onClose={() => {
            setConfirmOpen(false);
          }}
          onConfirm={confirmDelete}
          tone="danger"
          title={t('modifierGroups.confirmDelete.title', { name: localize(group.name, locale) })}
          description={t('modifierGroups.confirmDelete.body')}
          confirmLabel={t('modifierGroups.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
        />
      ) : null}
    </Card>
  );
}
