import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import {
  isApiError,
  useCategories,
  useMediaUrl,
  useModifierGroups,
  useProduct,
  useSaveProduct,
  useSetProductActive,
  useUploadMedia,
} from '@fnb/api-client';
import { MAX_UPLOAD_BYTES } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Can,
  Card,
  ConfirmDialog,
  DangerButton,
  ErrorState,
  FormActions,
  ImageUpload,
  Input,
  LocalizedInput,
  MoneyInput,
  PageHeader,
  Select,
  Skeleton,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage, useFieldErrorMessage } from '../../lib/form-errors';
import { RecipeEditor } from '../recipes/recipe-editor';
import { productFormSchema, productFormValues, productInput } from './product-form';
import { ProductModifierGroupsSection } from './product-modifier-groups-section';
import { ProductVariantsSection } from './product-variants-section';

import type { ProductFormInput, ProductFormOutput } from './product-form';
import type { Category, ModifierGroup, Product, ProductKind } from '@fnb/contract';

export interface ProductFormPageProps {
  /** The product to edit; null adds one. */
  productId: string | null;
  /** Back to the product list, after a save or on cancel. */
  onDone: () => void;
}

/** TD form (A4, MENU-10 → 14, 23): one product with its variants and modifier groups. */
export function ProductFormPage({ productId, onDone }: ProductFormPageProps) {
  const product = useProduct(productId);
  const categories = useCategories();
  const groups = useModifierGroups();
  const failed = product.isError || categories.isError || groups.isError;
  if (failed) {
    return (
      <Card>
        <ErrorState
          onRetry={() => {
            void product.refetch();
            void categories.refetch();
            void groups.refetch();
          }}
        />
      </Card>
    );
  }
  if ((productId !== null && !product.data) || !categories.data || !groups.data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton shape="line" />
        <Skeleton shape="rect" />
      </div>
    );
  }
  return (
    <ProductForm
      // A new product after a save starts a fresh form.
      key={product.data?.id ?? 'new'}
      product={product.data ?? null}
      categories={categories.data}
      groups={groups.data}
      onDone={onDone}
    />
  );
}

interface ProductFormProps {
  product: Product | null;
  categories: readonly Category[];
  groups: readonly ModifierGroup[];
  onDone: () => void;
}

const KINDS: readonly ProductKind[] = ['standard', 'open_price', 'addon'];
/** Form fields the API may report an issue on, by the path it uses. */
const API_FIELDS = {
  price: 'price',
  variants: 'variants',
  sku: 'sku',
  categoryId: 'categoryId',
  imageMediaId: 'imageMediaId',
  taxRatePercent: 'taxRate',
} as const;

function ProductForm({ product, categories, groups, onDone }: ProductFormProps) {
  const { t, i18n } = useTranslation(['menu', 'common', 'inventory']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const fieldError = useFieldErrorMessage();
  const canManage = usePermission('menu.manage');
  const save = useSaveProduct();
  const setActive = useSetProductActive();
  const upload = useUploadMedia('menu_image');
  const [groupIds, setGroupIds] = useState<string[]>(product?.modifierGroupIds ?? []);
  const [isStopOpen, setStopOpen] = useState(false);

  const form = useForm<ProductFormInput, unknown, ProductFormOutput>({
    resolver: zodResolver(productFormSchema),
    // Loaded once: a menu refresh while editing must not overwrite what is being typed.
    defaultValues: productFormValues(product),
  });
  const kind = useWatch({ control: form.control, name: 'kind' });
  const variantCount = useWatch({ control: form.control, name: 'variants' }).length;
  const imageMediaId = useWatch({ control: form.control, name: 'imageMediaId' });
  const imageUrl = useMediaUrl(imageMediaId);
  const isGroupsChanged =
    groupIds.length !== (product?.modifierGroupIds.length ?? 0) ||
    groupIds.some((id, index) => product?.modifierGroupIds[index] !== id);
  const isDirty = form.formState.isDirty || isGroupsChanged;

  // A rule on the whole list: from the schema it lands on `root`, from the API on the list.
  const variantsError = form.formState.errors.variants;
  const variantsListError =
    variantsError?.root ??
    (variantsError?.message ? { type: 'custom', message: variantsError.message } : undefined);

  const customErrors = {
    required: t('common:validation.required'),
    sku: t('productForm.errors.sku'),
    percent: t('productForm.errors.percent'),
    open_price: t('productForm.errors.openPrice'),
    not_found: t('productForm.errors.imageMissing'),
  };

  const submit = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync({
        id: product?.id ?? null,
        input: productInput(values),
        modifierGroupIds: groupIds,
      });
      const name = localize(saved.name, locale);
      toast({
        tone: 'success',
        message: product
          ? t('productForm.toast.saved', { name })
          : t('productForm.toast.created', { name }),
      });
      onDone();
    } catch (error) {
      const issues = isApiError(error) ? error.issues : [];
      let isShown = false;
      for (const issue of issues) {
        const field = API_FIELDS[issue.path as keyof typeof API_FIELDS] as
          (typeof API_FIELDS)[keyof typeof API_FIELDS] | undefined;
        if (field) {
          form.setError(field, { type: 'custom', message: issue.rule ?? 'custom' });
          isShown = true;
        }
      }
      if (!isShown) {
        toast({ tone: 'danger', message: apiErrorMessage(error) });
      }
    }
  });

  const pickImage = (file: File) => {
    upload.mutate(file, {
      onSuccess: (media) => {
        form.setValue('imageMediaId', media.id, { shouldDirty: true });
        form.clearErrors('imageMediaId');
      },
      onError: (error) => {
        toast({ tone: 'danger', message: apiErrorMessage(error) });
      },
    });
  };

  const changeActive = (isActive: boolean) => {
    if (!product) {
      return;
    }
    const name = localize(product.name, locale);
    setActive.mutate(
      { id: product.id, isActive },
      {
        onSuccess: () => {
          setStopOpen(false);
          toast({
            tone: 'success',
            message: isActive
              ? t('products.toast.activated', { name })
              : t('products.toast.deactivated', { name }),
          });
          onDone();
        },
        onError: (error) => {
          setStopOpen(false);
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  const categoryName = new Map(categories.map((row) => [row.id, localize(row.name, locale)]));
  const categoryOptions = categories.map((row) => ({
    value: row.id,
    label: row.parentId
      ? `${categoryName.get(row.parentId) ?? ''} › ${localize(row.name, locale)}`
      : localize(row.name, locale),
  }));
  const kindOptions = KINDS.map((value) => ({
    value,
    label: t(`productForm.kind.${value}`),
    description: t(`productForm.kindHint.${value}`),
  }));
  const title = product ? t('productForm.editTitle') : t('productForm.createTitle');
  const name = product ? localize(product.name, locale) : t('productForm.createTitle');
  const priceHint =
    kind === 'open_price'
      ? t('productForm.priceOpen')
      : variantCount > 0
        ? t('productForm.priceByVariant')
        : t('productForm.priceHint');

  return (
    <div className="flex flex-col gap-4">
      <form
        noValidate
        aria-label={title}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4"
      >
        <PageHeader
          breadcrumb={[
            { label: t('categories.crumb') },
            { label: t('products.title'), onSelect: onDone },
            { label: name },
          ]}
          title={title}
          description={
            <span className="flex flex-wrap items-center gap-2">
              {product ? (
                product.isActive ? (
                  <Badge tone="success" icon="check">
                    {t('products.status.available')}
                  </Badge>
                ) : (
                  <Badge icon="ban">{t('products.status.inactive')}</Badge>
                )
              ) : null}
              {isDirty ? <span>{t('productForm.unsaved')}</span> : null}
              {canManage ? null : <span>{t('productForm.readOnly')}</span>}
            </span>
          }
        />
        <fieldset disabled={!canManage} className="flex min-w-0 flex-col gap-4">
          <Card title={t('productForm.sections.info')}>
            <div className="flex flex-col gap-6 lg:flex-row">
              <div className="flex min-w-0 grow flex-col gap-4">
                <Controller
                  control={form.control}
                  name="name"
                  render={({ field, fieldState }) => (
                    <LocalizedInput
                      label={t('productForm.name')}
                      value={field.value}
                      onChange={field.onChange}
                      error={fieldError(fieldState.error)}
                    />
                  )}
                />
                <Controller
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <LocalizedInput
                      label={t('productForm.description')}
                      value={field.value}
                      onChange={field.onChange}
                      multiline
                    />
                  )}
                />
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Controller
                    control={form.control}
                    name="sku"
                    render={({ field, fieldState }) => (
                      <Input
                        label={t('productForm.sku')}
                        value={field.value}
                        onChange={field.onChange}
                        hint={t('productForm.skuHint')}
                        error={fieldError(fieldState.error, customErrors)}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="categoryId"
                    render={({ field, fieldState }) => (
                      <Select
                        label={t('productForm.category')}
                        options={categoryOptions}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder={t('productForm.categoryPlaceholder')}
                        error={fieldError(fieldState.error, customErrors)}
                        disabled={!canManage}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="kind"
                    render={({ field }) => (
                      <Select
                        label={t('productForm.kindLabel')}
                        options={kindOptions}
                        value={field.value}
                        onChange={field.onChange}
                        hint={t(`productForm.kindHint.${field.value}`)}
                        disabled={!canManage}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="price"
                    render={({ field, fieldState }) => (
                      <MoneyInput
                        label={t('productForm.price')}
                        value={kind === 'open_price' || variantCount > 0 ? null : field.value}
                        onChange={field.onChange}
                        disabled={kind === 'open_price' || variantCount > 0}
                        hint={priceHint}
                        error={fieldError(fieldState.error, customErrors)}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="taxRate"
                    render={({ field, fieldState }) => (
                      <Input
                        label={t('productForm.taxRate')}
                        value={field.value}
                        onChange={field.onChange}
                        inputMode="decimal"
                        suffix="%"
                        hint={t('productForm.taxRateHint')}
                        error={fieldError(fieldState.error, customErrors)}
                      />
                    )}
                  />
                </div>
                <Controller
                  control={form.control}
                  name="unit"
                  render={({ field }) => (
                    <LocalizedInput
                      label={t('productForm.unit')}
                      value={field.value}
                      onChange={field.onChange}
                    />
                  )}
                />
              </div>
              <Controller
                control={form.control}
                name="imageMediaId"
                render={({ fieldState }) => (
                  <ImageUpload
                    className="w-full shrink-0 lg:w-60"
                    label={t('productForm.image')}
                    src={imageUrl}
                    onSelect={pickImage}
                    onRemove={() => {
                      form.setValue('imageMediaId', null, { shouldDirty: true });
                    }}
                    uploading={upload.isPending}
                    disabled={!canManage}
                    hint={t('productForm.imageHint', {
                      size: Math.round(MAX_UPLOAD_BYTES / 1024 / 1024),
                    })}
                    error={fieldError(fieldState.error, customErrors)}
                  />
                )}
              />
            </div>
          </Card>
          {kind === 'open_price' && variantCount === 0 ? null : (
            <Card title={t('productForm.sections.variants')}>
              <ProductVariantsSection
                control={form.control}
                setValue={form.setValue}
                listError={fieldError(variantsListError, customErrors)}
              />
            </Card>
          )}
          <Card title={t('productForm.sections.groups')}>
            <ProductModifierGroupsSection
              groups={groups}
              value={groupIds}
              onChange={setGroupIds}
              disabled={!canManage}
            />
          </Card>
        </fieldset>
        {canManage ? (
          <FormActions
            danger={
              product ? (
                product.isActive ? (
                  <DangerButton
                    type="button"
                    icon="ban"
                    onClick={() => {
                      setStopOpen(true);
                    }}
                  >
                    {t('products.actions.deactivate')}
                  </DangerButton>
                ) : (
                  <Button
                    icon="restore"
                    loading={setActive.isPending}
                    onClick={() => {
                      changeActive(true);
                    }}
                  >
                    {t('products.actions.activate')}
                  </Button>
                )
              ) : undefined
            }
            secondary={<Button onClick={onDone}>{t('common:actions.cancel')}</Button>}
            primary={
              <Button type="submit" variant="primary" loading={save.isPending}>
                {t('productForm.save')}
              </Button>
            }
          />
        ) : (
          <div>
            <Button onClick={onDone}>{t('common:actions.back')}</Button>
          </div>
        )}
        {product ? (
          <ConfirmDialog
            open={isStopOpen}
            onClose={() => {
              setStopOpen(false);
            }}
            onConfirm={() => {
              changeActive(false);
            }}
            tone="danger"
            title={t('products.confirmDeactivate.title', { name })}
            description={t('products.confirmDeactivate.body')}
            confirmLabel={t('products.confirmDeactivate.confirm')}
            confirmIcon="ban"
            loading={setActive.isPending}
          />
        ) : null}
      </form>
      {product ? (
        <Can permission="inventory.view">
          <Card title={t('inventory:recipes.sectionTitle')}>
            <RecipeEditor product={product} groups={groups} />
          </Card>
        </Can>
      ) : null}
    </div>
  );
}
