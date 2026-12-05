import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCancelStockCount,
  useCloseStockCount,
  useIngredientGroups,
  useIngredients,
  useRecordStockCounts,
  useStockCount,
} from '@fnb/api-client';
import { formatDateTime, formatQuantity, formatTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DangerButton,
  DataTable,
  EmptyState,
  ErrorState,
  Money,
  PageHeader,
  Skeleton,
  StatCard,
  Textarea,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';
import { QuantityInput } from '../../shared-components/quantity-input';
import { StockCountStatusBadge } from './stock-count-status-badge';

import type { StockCountItem } from '@fnb/contract';
import type { BadgeTone, Column, IconName } from '@fnb/ui-web';

type Result = 'match' | 'short' | 'over' | 'todo';

const RESULT: Record<Result, { tone: BadgeTone; icon: IconName }> = {
  match: { tone: 'success', icon: 'check' },
  short: { tone: 'danger', icon: 'chevron-down' },
  over: { tone: 'warning', icon: 'chevron-right' },
  todo: { tone: 'neutral', icon: 'clock' },
};

function resultOf(item: StockCountItem): Result {
  if (item.difference === null) {
    return 'todo';
  }
  return item.difference === 0 ? 'match' : item.difference < 0 ? 'short' : 'over';
}

export interface StocktakePageProps {
  countId: string;
  onBack: () => void;
}

/**
 * K5 Counting (INV-40, 41): each count keeps the book quantity when it was typed, so sales go on
 * while counting. Closing books one adjustment `DC` of the differences; cancelling leaves stock
 * as it is.
 */
export function StocktakePage({ countId, onBack }: StocktakePageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canCount = usePermission('inventory.count');
  const count = useStockCount(countId);
  const ingredients = useIngredients({ includeInactive: true });
  const groups = useIngredientGroups();
  const record = useRecordStockCounts();
  const close = useCloseStockCount();
  const cancel = useCancelStockCount();
  const [drafts, setDrafts] = useState<Record<string, number | null>>({});
  const [dialog, setDialog] = useState<'close' | 'cancel' | null>(null);
  const [note, setNote] = useState('');
  const byId = new Map((ingredients.data ?? []).map((row) => [row.id, row]));
  const failed = (error: unknown) => {
    setDialog(null);
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  if (count.isError || ingredients.isError) {
    return (
      <Card>
        <ErrorState
          onRetry={() => {
            void count.refetch();
            void ingredients.refetch();
          }}
        />
      </Card>
    );
  }
  if (!count.data || !ingredients.data) {
    return <Skeleton shape="rect" />;
  }
  const data = count.data;
  const isOpen = data.status === 'open' && canCount;
  const changed = Object.entries(drafts).filter(([ingredientId, value]) => {
    const item = data.items.find((row) => row.ingredientId === ingredientId);
    return item !== undefined && item.countedQuantity !== value;
  });
  const counted = data.items.filter((item) => item.countedQuantity !== null);
  const short = counted.filter((item) => (item.difference ?? 0) < 0).length;
  const over = counted.filter((item) => (item.difference ?? 0) > 0).length;
  const totalValue = counted.every((item) => item.value !== null)
    ? counted.reduce((sum, item) => sum + (item.value ?? 0), 0)
    : null;
  const scope =
    data.groupIds === null
      ? t('counts.scopeAll')
      : data.groupIds
          .map((id) => localize(groups.data?.find((group) => group.id === id)?.name, locale))
          .join(', ');

  const saveCounts = () => {
    record.mutate(
      {
        id: data.id,
        input: {
          items: changed.map(([ingredientId, countedQuantity]) => ({
            ingredientId,
            countedQuantity,
          })),
        },
      },
      {
        onSuccess: () => {
          setDrafts({});
          toast({ tone: 'success', message: t('counts.savedCounts', { count: changed.length }) });
        },
        onError: failed,
      },
    );
  };

  const columns: Column<StockCountItem>[] = [
    {
      key: 'ingredient',
      header: t('counts.columns.ingredient'),
      cell: (item) => localize(byId.get(item.ingredientId)?.name, locale),
    },
    {
      key: 'book',
      header: t('counts.columns.book'),
      align: 'end',
      cell: (item) =>
        formatQuantity(
          item.bookQuantity ?? item.currentQuantity,
          byId.get(item.ingredientId)?.baseUnit ?? '',
          locale,
        ),
    },
    {
      key: 'counted',
      header: t('counts.columns.counted'),
      cell: (item) =>
        isOpen ? (
          <QuantityInput
            label={t('counts.countOf', {
              name: localize(byId.get(item.ingredientId)?.name, locale),
            })}
            hideLabel
            value={
              item.ingredientId in drafts
                ? (drafts[item.ingredientId] ?? null)
                : item.countedQuantity
            }
            unit={localize(byId.get(item.ingredientId)?.baseUnit, locale)}
            onChange={(value) => {
              setDrafts((current) => ({ ...current, [item.ingredientId]: value }));
            }}
          />
        ) : item.countedQuantity === null ? (
          '—'
        ) : (
          formatQuantity(item.countedQuantity, byId.get(item.ingredientId)?.baseUnit ?? '', locale)
        ),
    },
    {
      key: 'difference',
      header: t('counts.columns.difference'),
      align: 'end',
      cell: (item) =>
        item.difference === null
          ? '—'
          : formatQuantity(item.difference, byId.get(item.ingredientId)?.baseUnit ?? '', locale, {
              signed: true,
            }),
    },
    {
      key: 'value',
      header: t('counts.columns.value'),
      align: 'end',
      hideOnMobile: true,
      cell: (item) =>
        item.value === null || item.value === 0 ? '—' : <Money amount={item.value} />,
    },
    {
      key: 'result',
      header: t('counts.columns.result'),
      cell: (item) => {
        const result = resultOf(item);
        return (
          <Badge tone={RESULT[result].tone} icon={RESULT[result].icon}>
            {t(`counts.result.${result}`)}
          </Badge>
        );
      },
    },
    {
      key: 'at',
      header: t('counts.columns.at'),
      hideOnMobile: true,
      cell: (item) => (item.countedAt ? formatTime(item.countedAt, locale) : '—'),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[
          { label: t('crumb') },
          { label: t('counts.title'), onSelect: onBack },
          { label: data.code },
        ]}
        title={t('counts.detailTitle', { code: data.code })}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StockCountStatusBadge status={data.status} />
            <span>{t('counts.meta', { scope, time: formatDateTime(data.createdAt, locale) })}</span>
            {data.adjustmentCode ? (
              <span>{t('counts.adjustment', { code: data.adjustmentCode })}</span>
            ) : null}
          </span>
        }
        actions={
          isOpen ? (
            <>
              <DangerButton
                icon="ban"
                onClick={() => {
                  setDialog('cancel');
                }}
              >
                {t('counts.cancel')}
              </DangerButton>
              <Button
                variant="primary"
                icon="check"
                disabled={changed.length > 0 || counted.length === 0}
                onClick={() => {
                  setDialog('close');
                }}
              >
                {t('counts.close')}
              </Button>
            </>
          ) : undefined
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label={t('counts.stats.counted')}
          value={t('counts.progress', { counted: counted.length, total: data.items.length })}
        />
        <StatCard
          label={t('counts.stats.differences')}
          value={String(short + over)}
          note={t('counts.stats.shortOver', { short, over })}
        />
        {totalValue === null ? null : (
          <StatCard
            label={t('counts.stats.value')}
            value={<Money amount={totalValue} />}
            note={t('counts.stats.valueNote')}
          />
        )}
      </div>
      {data.status === 'open' && data.pendingDeductionCount > 0 ? (
        <Notice tone="warning">{t('counts.pending', { count: data.pendingDeductionCount })}</Notice>
      ) : null}
      <Notice>{t('counts.rule')}</Notice>
      <DataTable
        label={t('counts.linesLabel')}
        columns={columns}
        rows={data.items}
        rowKey={(item) => item.ingredientId}
        rowTone={(item) => (resultOf(item) === 'short' ? 'warning' : 'default')}
        empty={<EmptyState title={t('counts.noItems')} />}
        footer={
          isOpen ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {changed.length > 0 ? (
                <span className="text-text-muted text-sm">
                  {t('counts.unsaved', { count: changed.length })}
                </span>
              ) : null}
              <Button
                icon="check"
                loading={record.isPending}
                disabled={changed.length === 0}
                onClick={saveCounts}
              >
                {t('counts.saveCounts')}
              </Button>
            </div>
          ) : null
        }
      />
      <ConfirmDialog
        open={dialog === 'close'}
        tone="danger"
        title={t('counts.confirmClose.title', { code: data.code })}
        description={t('counts.confirmClose.body', {
          lines: short + over,
          skipped: data.items.length - counted.length,
        })}
        confirmLabel={t('counts.confirmClose.confirm')}
        confirmIcon="check"
        loading={close.isPending}
        onClose={() => {
          setDialog(null);
        }}
        onConfirm={() => {
          close.mutate(
            { id: data.id, input: { note: note.trim() === '' ? null : note.trim() } },
            {
              onSuccess: (closed) => {
                setDialog(null);
                toast({
                  tone: 'success',
                  message: closed.adjustmentCode
                    ? t('counts.closedWith', { code: closed.adjustmentCode })
                    : t('counts.closedNoDiff'),
                });
              },
              onError: failed,
            },
          );
        }}
      >
        <div className="flex flex-col gap-3">
          {totalValue === null ? null : (
            <p className="text-sm">
              {t('counts.confirmClose.value')} <Money amount={totalValue} />
            </p>
          )}
          <Textarea
            label={t('counts.confirmClose.note')}
            value={note}
            maxLength={500}
            onChange={setNote}
          />
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'cancel'}
        tone="danger"
        title={t('counts.confirmCancel.title', { code: data.code })}
        description={t('counts.confirmCancel.body')}
        confirmLabel={t('counts.cancel')}
        confirmIcon="ban"
        loading={cancel.isPending}
        onClose={() => {
          setDialog(null);
        }}
        onConfirm={() => {
          cancel.mutate(data.id, {
            onSuccess: () => {
              setDialog(null);
              toast({ tone: 'success', message: t('counts.cancelled', { code: data.code }) });
            },
            onError: failed,
          });
        }}
      />
    </div>
  );
}
