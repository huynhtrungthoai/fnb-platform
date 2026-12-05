import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCashAccounts,
  useMediaUrl,
  usePayGoodsReceipt,
  useReverseStockDocument,
} from '@fnb/api-client';
import { formatDateTime, formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DangerButton,
  DataTable,
  Dialog,
  Money,
  Select,
  Textarea,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';

import type { GoodsReceipt, GoodsReceiptLine, Ingredient } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface GoodsReceiptViewProps {
  receipt: GoodsReceipt;
  ingredients: readonly Ingredient[];
  onDone: () => void;
}

/**
 * A booked goods receipt: read only. It may be paid later (INV-22) or reversed (INV-25), which
 * books opposite lines at the receipt's own cost; it is never edited.
 */
export function GoodsReceiptView({ receipt, ingredients, onDone }: GoodsReceiptViewProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canReceive = usePermission('inventory.receive');
  const canUseCashbook = usePermission('cashbook.create');
  const canPay = canReceive && canUseCashbook;
  const canReverse = usePermission('inventory.adjust');
  const funds = useCashAccounts({ enabled: canPay });
  const pay = usePayGoodsReceipt();
  const reverse = useReverseStockDocument();
  const [dialog, setDialog] = useState<'pay' | 'reverse' | null>(null);
  const [fundId, setFundId] = useState('');
  const [payNote, setPayNote] = useState('');
  const invoiceUrl = useMediaUrl(receipt.invoiceMediaId);
  const byId = new Map(ingredients.map((row) => [row.id, row]));
  const failed = (error: unknown) => {
    setDialog(null);
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };
  const fundOptions = (funds.data ?? [])
    .filter((fund) => fund.isActive && (fund.kind === 'safe' || fund.kind === 'bank'))
    .map((fund) => ({ value: fund.id, label: fund.name }));

  const columns: Column<GoodsReceiptLine>[] = [
    {
      key: 'ingredient',
      header: t('receipts.columns.ingredient'),
      cell: (line) => localize(byId.get(line.ingredientId)?.name, locale),
    },
    {
      key: 'quantity',
      header: t('receipts.columns.quantity'),
      align: 'end',
      cell: (line) => formatQuantity(line.quantity, line.unitName, locale),
    },
    {
      key: 'base',
      header: t('receipts.columns.base'),
      align: 'end',
      hideOnMobile: true,
      cell: (line) =>
        formatQuantity(line.baseQuantity, byId.get(line.ingredientId)?.baseUnit ?? '', locale),
    },
    {
      key: 'price',
      header: t('receipts.columns.price'),
      align: 'end',
      cell: (line) => (line.unitPrice === null ? '—' : <Money amount={line.unitPrice} />),
    },
    {
      key: 'discount',
      header: t('receipts.columns.discount'),
      align: 'end',
      hideOnMobile: true,
      cell: (line) => (line.discount ? <Money amount={-line.discount} /> : '—'),
    },
    {
      key: 'total',
      header: t('receipts.columns.total'),
      align: 'end',
      cell: (line) => (line.lineTotal === null ? '—' : <Money amount={line.lineTotal} />),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      {receipt.status === 'reversed' ? (
        <Notice tone="danger" icon="undo">
          {t('receipts.reversedNote', {
            time: receipt.reversedAt ? formatDateTime(receipt.reversedAt, locale) : '',
            reason: receipt.reverseReason ?? '',
          })}
        </Notice>
      ) : null}
      <Card title={t('receipts.sections.info')}>
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-text-muted">{t('receipts.fields.supplier')}</dt>
            <dd>{receipt.supplierName ?? t('receipts.noSupplier')}</dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('receipts.fields.receivedAt')}</dt>
            <dd>{formatDateTime(receipt.receivedAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('receipts.fields.invoiceNumber')}</dt>
            <dd>{receipt.supplierInvoiceNumber ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-text-muted">{t('receipts.fields.payment')}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              {receipt.paymentStatus === 'paid' ? (
                <Badge tone="success" icon="check">
                  {t('documents.payment.paid')}
                </Badge>
              ) : (
                <Badge tone="warning" icon="clock">
                  {t('documents.payment.unpaid')}
                </Badge>
              )}
              {receipt.cashVoucherCode ? <code>{receipt.cashVoucherCode}</code> : null}
            </dd>
          </div>
          {receipt.note ? (
            <div className="md:col-span-2">
              <dt className="text-text-muted">{t('receipts.fields.note')}</dt>
              <dd>{receipt.note}</dd>
            </div>
          ) : null}
          {invoiceUrl ? (
            <div className="md:col-span-2">
              <dt className="text-text-muted">{t('receipts.fields.invoiceImage')}</dt>
              <dd>
                <a
                  className="text-primary-text underline"
                  href={invoiceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('receipts.openInvoice')}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      </Card>
      <Card title={t('receipts.sections.lines')}>
        <DataTable
          label={t('receipts.linesLabel')}
          columns={columns}
          rows={receipt.lines}
          rowKey={(line) => line.id}
          footer={
            receipt.total === null ? null : (
              <p className="text-end font-semibold">
                {t('receipts.total')} <Money amount={receipt.total} />
              </p>
            )
          }
        />
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        {receipt.status === 'completed' && canReverse ? (
          <DangerButton
            icon="undo"
            onClick={() => {
              setDialog('reverse');
            }}
          >
            {t('documents.reverse.action')}
          </DangerButton>
        ) : null}
        <div className="grow" />
        <Button onClick={onDone}>{t('common:actions.back')}</Button>
        {receipt.status === 'completed' && receipt.paymentStatus === 'unpaid' && canPay ? (
          <Button
            variant="primary"
            icon="wallet"
            onClick={() => {
              setDialog('pay');
            }}
          >
            {t('receipts.pay.action')}
          </Button>
        ) : null}
      </div>
      {dialog === 'pay' ? (
        <Dialog
          open
          onClose={() => {
            setDialog(null);
          }}
          title={t('receipts.pay.title', { code: receipt.code })}
          description={t('receipts.pay.description')}
          footer={
            <>
              <Button
                onClick={() => {
                  setDialog(null);
                }}
              >
                {t('common:actions.cancel')}
              </Button>
              <Button
                variant="primary"
                icon="check"
                loading={pay.isPending}
                disabled={fundId === ''}
                onClick={() => {
                  pay.mutate(
                    {
                      id: receipt.id,
                      input: { accountId: fundId, note: payNote.trim() === '' ? null : payNote },
                    },
                    {
                      onSuccess: (paid) => {
                        setDialog(null);
                        toast({
                          tone: 'success',
                          message: t('receipts.pay.done', { voucher: paid.cashVoucherCode ?? '' }),
                        });
                      },
                      onError: failed,
                    },
                  );
                }}
              >
                {t('receipts.pay.confirm')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              {t('receipts.pay.amount')}{' '}
              {receipt.total === null ? '—' : <Money amount={receipt.total} />}
            </p>
            <Select
              label={t('receipts.pay.fund')}
              options={fundOptions}
              value={fundId}
              placeholder={t('receipts.pay.pickFund')}
              onChange={setFundId}
            />
            <Textarea
              label={t('receipts.fields.note')}
              value={payNote}
              maxLength={300}
              onChange={setPayNote}
            />
          </div>
        </Dialog>
      ) : null}
      <ConfirmDialog
        open={dialog === 'reverse'}
        tone="danger"
        title={t('documents.reverse.title', { code: receipt.code })}
        description={
          receipt.paymentStatus === 'paid'
            ? t('receipts.reversePaidBody')
            : t('documents.reverse.body')
        }
        confirmLabel={t('documents.reverse.confirm')}
        confirmIcon="undo"
        reasonRequired
        reasonLabel={t('documents.reverse.reasonLabel')}
        loading={reverse.isPending}
        onClose={() => {
          setDialog(null);
        }}
        onConfirm={(reason) => {
          reverse.mutate(
            { type: 'goods_receipt', id: receipt.id, input: { reason } },
            {
              onSuccess: () => {
                setDialog(null);
                toast({
                  tone: 'success',
                  message: t('documents.reverse.done', { code: receipt.code }),
                });
              },
              onError: failed,
            },
          );
        }}
      />
    </div>
  );
}
