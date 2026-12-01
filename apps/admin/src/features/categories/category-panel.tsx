import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import {
  isApiError,
  useCreateCategory,
  useDeleteCategory,
  useMediaUrl,
  useUpdateCategory,
  useUploadMedia,
} from '@fnb/api-client';
import { MAX_UPLOAD_BYTES, categoryColorSchema, localizedTextSchema } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Card,
  ConfirmDialog,
  DangerButton,
  IconButton,
  ImageUpload,
  LocalizedInput,
  Select,
  Switch,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage, useFieldErrorMessage } from '../../lib/form-errors';
import { CategoryColorPicker } from '../../shared-components/category-color';

import type { Category } from '@fnb/contract';

const formSchema = z.object({
  name: localizedTextSchema,
  color: categoryColorSchema.nullable(),
  /** `none`: top level. Radix Select cannot hold an empty value. */
  parentId: z.string(),
  showOnPos: z.boolean(),
  showOnline: z.boolean(),
  imageMediaId: z.string().nullable(),
});

type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

const NO_PARENT = 'none';

export interface CategoryPanelProps {
  /** The category being edited; null adds a new one. */
  category: Category | null;
  /** Every category, to offer parents. */
  categories: readonly Category[];
  onClose: () => void;
  /** After a save; the id of the saved category. */
  onSaved: (id: string) => void;
}

/** TD1 side panel: add or edit one category; delete through a danger confirmation. */
export function CategoryPanel({ category, categories, onClose, onSaved }: CategoryPanelProps) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const fieldError = useFieldErrorMessage();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const remove = useDeleteCategory();
  const [isConfirmOpen, setConfirmOpen] = useState(false);

  const hasChildren = category ? categories.some((row) => row.parentId === category.id) : false;
  // MENU-03: a parent is a top-level category other than this one; a parent stays top level.
  const parentOptions = [
    { value: NO_PARENT, label: t('categories.panel.parentNone') },
    ...categories
      .filter((row) => row.parentId === null && row.id !== category?.id)
      .map((row) => ({ value: row.id, label: localize(row.name, locale) })),
  ];

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    values: {
      name: category?.name ?? { vi: '' },
      color: category?.color ?? null,
      parentId: category?.parentId ?? NO_PARENT,
      showOnPos: category?.showOnPos ?? true,
      showOnline: category?.showOnline ?? true,
      imageMediaId: category?.imageMediaId ?? null,
    },
  });
  const upload = useUploadMedia('menu_image');
  const imageUrl = useMediaUrl(useWatch({ control: form.control, name: 'imageMediaId' }));
  const isSaving = create.isPending || update.isPending;

  const submit = form.handleSubmit(async (output) => {
    const input = {
      name: output.name,
      color: output.color,
      parentId: output.parentId === NO_PARENT ? null : output.parentId,
      showOnPos: output.showOnPos,
      showOnline: output.showOnline,
      imageMediaId: output.imageMediaId,
    };
    try {
      const saved = category
        ? await update.mutateAsync({ id: category.id, input })
        : await create.mutateAsync(input);
      const name = localize(saved.name, locale);
      toast({
        tone: 'success',
        message: category
          ? t('categories.toast.saved', { name })
          : t('categories.toast.created', { name }),
      });
      onSaved(saved.id);
    } catch (error) {
      if (isApiError(error) && error.issues.some((issue) => issue.path === 'parentId')) {
        form.setError('parentId', { type: 'custom', message: 'maxDepth' });
        return;
      }
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    }
  });

  const confirmDelete = () => {
    if (!category) {
      return;
    }
    remove.mutate(category.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast({
          tone: 'success',
          message: t('categories.toast.deleted', { name: localize(category.name, locale) }),
        });
        onClose();
      },
      onError: (error) => {
        setConfirmOpen(false);
        toast({ tone: 'danger', message: apiErrorMessage(error) });
      },
    });
  };

  const title = category
    ? t('categories.panel.editTitle', { name: localize(category.name, locale) })
    : t('categories.panel.createTitle');

  return (
    <Card padding="none" className="w-full shrink-0 shadow-md lg:w-112">
      <form noValidate onSubmit={(event) => void submit(event)} aria-label={title}>
        <div className="border-border flex items-center gap-2 border-b px-5 py-4">
          <h2 className="text-text grow text-lg font-bold">{title}</h2>
          <IconButton icon="x" label={t('categories.panel.close')} onClick={onClose} />
        </div>
        <div className="flex flex-col gap-4 px-5 py-5">
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <LocalizedInput
                label={t('categories.panel.name')}
                value={field.value}
                onChange={field.onChange}
                error={fieldError(fieldState.error)}
              />
            )}
          />
          <Controller
            control={form.control}
            name="color"
            render={({ field }) => (
              <CategoryColorPicker
                label={t('categories.panel.color')}
                hint={t('categories.panel.colorHint')}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={form.control}
            name="parentId"
            render={({ field, fieldState }) => (
              <Select
                label={t('categories.panel.parent')}
                options={parentOptions}
                value={field.value}
                onChange={field.onChange}
                hint={t('categories.panel.parentHint')}
                error={fieldError(fieldState.error, { maxDepth: t('categories.errors.maxDepth') })}
                disabled={hasChildren}
              />
            )}
          />
          <ImageUpload
            className="w-full max-w-60"
            label={t('categories.panel.image')}
            hint={t('categories.panel.imageHint', {
              size: Math.round(MAX_UPLOAD_BYTES / 1024 / 1024),
            })}
            src={imageUrl}
            uploading={upload.isPending}
            onSelect={(file) => {
              upload.mutate(file, {
                onSuccess: (media) => {
                  form.setValue('imageMediaId', media.id, { shouldDirty: true });
                },
                onError: (error) => {
                  toast({ tone: 'danger', message: apiErrorMessage(error) });
                },
              });
            }}
            onRemove={() => {
              form.setValue('imageMediaId', null, { shouldDirty: true });
            }}
          />
          <div className="flex flex-col gap-1">
            <Controller
              control={form.control}
              name="showOnPos"
              render={({ field }) => (
                <Switch
                  checked={field.value}
                  onChange={field.onChange}
                  label={t('categories.panel.showOnPos')}
                />
              )}
            />
            <Controller
              control={form.control}
              name="showOnline"
              render={({ field }) => (
                <Switch
                  checked={field.value}
                  onChange={field.onChange}
                  label={t('categories.panel.showOnline')}
                />
              )}
            />
          </div>
        </div>
        <div className="border-border bg-bg-subtle flex flex-wrap items-center gap-2 rounded-b-lg border-t px-5 py-4">
          {category ? (
            <DangerButton
              type="button"
              icon="trash"
              onClick={() => {
                setConfirmOpen(true);
              }}
            >
              {t('categories.panel.delete')}
            </DangerButton>
          ) : null}
          <span className="grow" />
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" variant="primary" loading={isSaving}>
            {category ? t('categories.panel.save') : t('categories.panel.create')}
          </Button>
        </div>
      </form>
      {category ? (
        <ConfirmDialog
          open={isConfirmOpen}
          onClose={() => {
            setConfirmOpen(false);
          }}
          onConfirm={confirmDelete}
          tone="danger"
          title={t('categories.confirmDelete.title', { name: localize(category.name, locale) })}
          description={t('categories.confirmDelete.body')}
          confirmLabel={t('categories.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
        />
      ) : null}
    </Card>
  );
}
