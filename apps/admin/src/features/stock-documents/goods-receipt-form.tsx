import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCashAccounts,
  useCompleteGoodsReceipt,
  useCreateGoodsReceipt,
  useDeleteGoodsReceipt,
  useMediaUrl,
  useUpdateGoodsReceipt,
  useUploadMedia,
} from '@fnb/api-client';
import {
  createGoodsReceiptSchema,
  MAX_UPLOAD_BYTES,
  updateGoodsReceiptSchema,
} from '@fnb/contract';
import { formatNumber, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Card,
  ConfirmDialog,
  DangerButton,
  FormActions,
  ImageUpload,
  Input,
  Money,
  Select,
  Textarea,
  toast,
  usePermission,
} from '@fnb/ui-web';
import { uuidv7 } from '@fnb/utils';

import { fromDateTimeInput, toDateTimeInput } from '../../lib/date-input';
import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';
import {
  previewLineTotal,
  ReceiptLines,
  receiptDraftLines,
  receiptLineInput,
} from './receipt-lines';

import type { ReceiptLineDraft } from './receipt-lines';
import type { GoodsReceipt, Ingredient, Supplier, Warehouse } from '@fnb/contract';

const UNPAID = 'unpaid';
const NO_SUPPLIER = 'none';

export interface GoodsReceiptFormProps {
  /** The draft to edit; null starts a new one. */
  receipt: GoodsReceipt | null;
  ingredients: readonly Ingredient[];
  suppliers: readonly Supplier[];
  warehouse: Warehouse | undefined;
  /** The new draft got its id and code: show it at its own address. */
  onCreated: (id: string) => void;
  onDone: () => void;
}

/**
 * K4 Goods receipt draft (INV-20 → 22): supplier, invoice, lines in purchase units. Saving keeps
 * a draft; completing books the stock and, when a fund is chosen, pays the supplier from it.
 */
export function GoodsReceiptForm({
  receipt,
  ingredients,
  suppliers,
  warehouse,
  onCreated,
  onDone,
}: GoodsReceiptFormProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canPay = usePermission('cashbook.create');
  const funds = useCashAccounts({ enabled: canPay });
  const create = useCreateGoodsReceipt();
  const update = useUpdateGoodsReceipt();
  const complete = useCompleteGoodsReceipt();
  const remove = useDeleteGoodsReceipt();
  const upload = useUploadMedia('stock_invoice');
  const [id] = useState(() => receipt?.id ?? uuidv7());
  const [isSaved, setSaved] = useState(receipt !== null);
  const [supplierId, setSupplierId] = useState(receipt?.supplierId ?? NO_SUPPLIER);
  const [invoiceNumber, setInvoiceNumber] = useState(receipt?.supplierInvoiceNumber ?? '');
  const [invoiceMediaId, setInvoiceMediaId] = useState<string | null>(
    receipt?.invoiceMediaId ?? null,
  );
  const [receivedAt, setReceivedAt] = useState(toDateTimeInput(receipt?.receivedAt ?? new Date()));
  const [note, setNote] = useState(receipt?.note ?? '');
  const [lines, setLines] = useState<ReceiptLineDraft[]>(() => receiptDraftLines(receipt));
  const [payWith, setPayWith] = useState(UNPAID);
  const [confirming, setConfirming] = useState<'complete' | 'delete' | null>(null);
  const [isSubmitted, setSubmitted] = useState(false);
  const invoiceUrl = useMediaUrl(invoiceMediaId, 'thumb');

  const receivedIso = fromDateTimeInput(receivedAt);
  const fields = {
    supplierId: supplierId === NO_SUPPLIER ? null : supplierId,
    supplierInvoiceNumber: invoiceNumber.trim() === '' ? null : invoiceNumber.trim(),
    invoiceMediaId,
    ...(receivedIso ? { receivedAt: receivedIso } : {}),
    note: note.trim() === '' ? null : note.trim(),
    lines: lines.map(receiptLineInput),
  };
  const parsed = createGoodsReceiptSchema.safeParse({ id, ...fields });
  const totals = lines.map(previewLineTotal);
  const total = totals.every((value) => value !== null)
    ? totals.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : null;
  const busy = create.isPending || update.isPending || complete.isPending;
  const fundOptions = (funds.data ?? []).filter(
    (fund) => fund.isActive && (fund.kind === 'safe' || fund.kind === 'bank'),
  );
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  /** Creates the draft the first time, then sends the whole form as an edit. */
  const save = async (): Promise<GoodsReceipt | null> => {
    setSubmitted(true);
    if (!parsed.success) {
      return null;
    }
    try {
      if (isSaved) {
        const input = updateGoodsReceiptSchema.parse(fields);
        return await update.mutateAsync({ id, input });
      }
      const created = await create.mutateAsync(parsed.data);
      setSaved(true);
      return created;
    } catch (error) {
      failed(error);
      return null;
    }
  };

  const saveDraft = async () => {
    const saved = await save();
    if (saved) {
      toast({ tone: 'success', message: t('receipts.toast.saved', { code: saved.code }) });
      if (!receipt) {
        onCreated(saved.id);
      }
    }
  };

  const completeReceipt = async () => {
    const saved = await save();
    setConfirming(null);
    if (!saved) {
      return;
    }
    complete.mutate(
      {
        id,
        input: { payment: payWith === UNPAID ? null : { accountId: payWith, note: null } },
      },
      {
        onSuccess: (done) => {
          toast({ tone: 'success', message: t('receipts.toast.completed', { code: done.code }) });
          onDone();
        },
        onError: failed,
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card title={t('receipts.sections.info')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label={t('receipts.fields.supplier')}
            options={[
              { value: NO_SUPPLIER, label: t('receipts.noSupplier') },
              ...suppliers
                .filter((row) => row.isActive || row.id === supplierId)
                .map((row) => ({ value: row.id, label: row.name })),
            ]}
            value={supplierId}
            onChange={setSupplierId}
          />
          <Input
            label={t('receipts.fields.warehouse')}
            value={localize(warehouse?.name, locale)}
            readOnly
            onChange={() => undefined}
          />
          <Input
            type="datetime-local"
            label={t('receipts.fields.receivedAt')}
            value={receivedAt}
            onChange={setReceivedAt}
            error={isSubmitted && !receivedIso ? t('receipts.errors.receivedAt') : undefined}
          />
          <Input
            label={t('receipts.fields.invoiceNumber')}
            value={invoiceNumber}
            maxLength={60}
            onChange={setInvoiceNumber}
          />
        </div>
        <div className="mt-4 max-w-sm">
          <ImageUpload
            label={t('receipts.fields.invoiceImage')}
            src={invoiceUrl}
            aspect="4:3"
            uploading={upload.isPending}
            hint={t('receipts.fields.invoiceImageHint', {
              size: formatNumber(MAX_UPLOAD_BYTES / 1024 / 1024, locale),
            })}
            onSelect={(file) => {
              upload.mutate(file, {
                onSuccess: (media) => {
                  setInvoiceMediaId(media.id);
                },
                onError: failed,
              });
            }}
            onRemove={() => {
              setInvoiceMediaId(null);
            }}
          />
        </div>
      </Card>
      <Card title={t('receipts.sections.lines')}>
        <ReceiptLines lines={lines} onChange={setLines} ingredients={ingredients} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-text-muted text-sm">{t('receipts.avgHint')}</span>
          <span className="font-semibold">
            {t('receipts.total')} {total === null ? '—' : <Money amount={total} />}
          </span>
        </div>
        {isSubmitted && !parsed.success ? (
          <div className="mt-3">
            <Notice tone="danger">{t('receipts.errors.lines')}</Notice>
          </div>
        ) : null}
      </Card>
      <Card title={t('receipts.sections.payment')}>
        <div className="flex flex-col gap-4">
          <Select
            label={t('receipts.fields.payment')}
            options={[
              { value: UNPAID, label: t('receipts.payLater') },
              ...fundOptions.map((fund) => ({
                value: fund.id,
                label: t(`receipts.payNow.${fund.kind === 'bank' ? 'bank' : 'safe'}`, {
                  fund: fund.name,
                }),
              })),
            ]}
            value={payWith}
            onChange={setPayWith}
            hint={canPay ? t('receipts.payHint') : t('receipts.payNeedsCashbook')}
          />
          <Textarea
            label={t('receipts.fields.note')}
            value={note}
            maxLength={500}
            onChange={setNote}
          />
        </div>
      </Card>
      <Notice>{t('receipts.completeHint')}</Notice>
      <FormActions
        danger={
          isSaved ? (
            <DangerButton
              icon="trash"
              onClick={() => {
                setConfirming('delete');
              }}
            >
              {t('receipts.delete')}
            </DangerButton>
          ) : undefined
        }
        secondary={
          <>
            <Button onClick={onDone}>{t('common:actions.cancel')}</Button>
            <Button
              icon="file"
              loading={create.isPending || update.isPending}
              onClick={() => void saveDraft()}
            >
              {t('receipts.saveDraft')}
            </Button>
          </>
        }
        primary={
          <Button
            variant="primary"
            icon="check"
            loading={complete.isPending}
            disabled={busy}
            onClick={() => {
              setSubmitted(true);
              if (parsed.success && lines.length > 0) {
                setConfirming('complete');
              }
            }}
          >
            {t('receipts.complete')}
          </Button>
        }
      />
      <ConfirmDialog
        open={confirming === 'complete'}
        title={
          receipt
            ? t('receipts.confirmComplete.title', { code: receipt.code })
            : t('receipts.confirmComplete.titleNew')
        }
        description={t('receipts.confirmComplete.body', { count: lines.length })}
        confirmLabel={t('receipts.complete')}
        confirmIcon="check"
        loading={busy}
        onClose={() => {
          setConfirming(null);
        }}
        onConfirm={() => void completeReceipt()}
      />
      <ConfirmDialog
        open={confirming === 'delete'}
        tone="danger"
        title={t('receipts.confirmDelete.title', { code: receipt?.code ?? '' })}
        description={t('receipts.confirmDelete.body')}
        confirmLabel={t('receipts.delete')}
        confirmIcon="trash"
        loading={remove.isPending}
        onClose={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          remove.mutate(id, {
            onSuccess: () => {
              setConfirming(null);
              toast({ tone: 'success', message: t('receipts.toast.deleted') });
              onDone();
            },
            onError: (error) => {
              setConfirming(null);
              failed(error);
            },
          });
        }}
      />
    </div>
  );
}
