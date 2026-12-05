import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useIngredients, useReverseStockDocument, useStockIssue } from '@fnb/api-client';
import { formatDateTime, formatQuantity, formatUnitCost, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  ConfirmDialog,
  DangerButton,
  DataTable,
  Dialog,
  EmptyState,
  Money,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { DocumentStatusBadge } from './document-status-badge';

import type { StockIssue } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

type Line = StockIssue['lines'][number];

export interface StockIssueDetailDialogProps {
  kind: 'issue' | 'adjustment';
  id: string;
  onClose: () => void;
}

/** A write-off or adjustment with its lines, and its reversal (INV-25). */
export function StockIssueDetailDialog({ kind, id, onClose }: StockIssueDetailDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const document = useStockIssue(kind, id);
  const ingredients = useIngredients({ includeInactive: true });
  const reverse = useReverseStockDocument();
  const canReverse = usePermission(kind === 'issue' ? 'inventory.issue' : 'inventory.adjust');
  const [isReversing, setReversing] = useState(false);
  const byId = new Map((ingredients.data ?? []).map((row) => [row.id, row]));
  const data = document.data;

  const columns: Column<Line>[] = [
    {
      key: 'ingredient',
      header: t('issues.columns.ingredient'),
      cell: (line) => localize(byId.get(line.ingredientId)?.name, locale),
    },
    {
      key: 'quantity',
      header: t('issues.columns.quantity'),
      align: 'end',
      cell: (line) =>
        formatQuantity(
          kind === 'issue' ? -line.quantity : line.quantity,
          byId.get(line.ingredientId)?.baseUnit ?? '',
          locale,
          { signed: true },
        ),
    },
    {
      key: 'cost',
      header: t('issues.columns.unitCost'),
      align: 'end',
      hideOnMobile: true,
      cell: (line) =>
        line.unitCost === null
          ? '—'
          : formatUnitCost(line.unitCost, byId.get(line.ingredientId)?.baseUnit ?? '', locale),
    },
    {
      key: 'value',
      header: t('issues.columns.value'),
      align: 'end',
      cell: (line) => (line.value === null ? '—' : <Money amount={line.value} />),
    },
    {
      key: 'note',
      header: t('issues.columns.note'),
      hideOnMobile: true,
      cell: (line) => line.note ?? '—',
    },
  ];

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={data ? data.code : t(`documents.types.${kind}`)}
      description={
        data
          ? [
              t(`documents.types.${kind}`),
              data.reason ? t(`issues.reasons.${data.reason}`) : null,
              formatDateTime(data.occurredAt, locale),
            ]
              .filter(Boolean)
              .join(' · ')
          : undefined
      }
      footer={
        <>
          {data?.status === 'completed' && canReverse ? (
            <DangerButton
              icon="undo"
              onClick={() => {
                setReversing(true);
              }}
            >
              {t('documents.reverse.action')}
            </DangerButton>
          ) : null}
          <Button onClick={onClose}>{t('common:actions.close')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {data ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <DocumentStatusBadge status={data.status} />
            {data.note ? <span>{data.note}</span> : null}
            {data.reverseReason ? (
              <span className="text-text-muted">
                {t('documents.reverse.reason', { reason: data.reverseReason })}
              </span>
            ) : null}
            {data.totalValue === null ? null : (
              <span className="ms-auto font-semibold">
                <Money amount={data.totalValue} />
              </span>
            )}
          </div>
        ) : null}
        <DataTable
          label={t('issues.linesLabel')}
          columns={columns}
          rows={data?.lines}
          rowKey={(line) => line.id}
          loading={document.isPending}
          error={document.isError}
          onRetry={() => {
            void document.refetch();
          }}
          empty={<EmptyState title={t('issues.noLines')} />}
        />
      </div>
      {isReversing && data ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('documents.reverse.title', { code: data.code })}
          description={t('documents.reverse.body')}
          confirmLabel={t('documents.reverse.confirm')}
          confirmIcon="undo"
          reasonRequired
          reasonLabel={t('documents.reverse.reasonLabel')}
          loading={reverse.isPending}
          onClose={() => {
            setReversing(false);
          }}
          onConfirm={(reason) => {
            reverse.mutate(
              { type: kind, id: data.id, input: { reason } },
              {
                onSuccess: () => {
                  setReversing(false);
                  toast({
                    tone: 'success',
                    message: t('documents.reverse.done', { code: data.code }),
                  });
                },
                onError: (error) => {
                  setReversing(false);
                  toast({ tone: 'danger', message: apiErrorMessage(error) });
                },
              },
            );
          }}
        />
      ) : null}
    </Dialog>
  );
}
