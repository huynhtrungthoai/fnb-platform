import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { Badge, DataTable, Money, MoneyInput } from '@fnb/ui-web';

import { OtherBranchValue } from './branch-columns';
import { SoldOutControl } from './sold-out-control';

import type { BranchPriceDraft, SavedBranchMenu } from './branch-price-draft';
import type { BranchMenu, Modifier, ModifierGroup } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';
import type { ReactNode } from 'react';

type OptionRow =
  | { kind: 'group'; group: ModifierGroup }
  | { kind: 'option'; group: ModifierGroup; option: Modifier };

export interface OptionPricesTableProps {
  groups: readonly ModifierGroup[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  branchName: string;
  saved: SavedBranchMenu;
  /** Sold-out marks at the working branch. */
  soldOut: BranchMenu['modifiers'];
  draft: BranchPriceDraft;
  canPrice: boolean;
  canAvailability: boolean;
  busyId: string | null;
  onPrice: (modifierId: string, price: number | null) => void;
  onSoldOut: (modifierId: string, until: 'next_business_day' | 'manual' | null) => void;
  others: readonly { id: string; name: string; saved: SavedBranchMenu; menu?: BranchMenu }[];
  empty: ReactNode;
}

/** TD3 options tab: extra prices and sold-out options per branch (MENU-24, 31). */
export function OptionPricesTable({
  groups,
  loading,
  error,
  onRetry,
  branchName,
  saved,
  soldOut,
  draft,
  canPrice,
  canAvailability,
  busyId,
  onPrice,
  onSoldOut,
  others,
  empty,
}: OptionPricesTableProps) {
  const { t, i18n } = useTranslation('menu');
  const locale = resolveLocale(i18n.language);
  const rows: OptionRow[] | undefined = groups?.flatMap((group) => [
    { kind: 'group' as const, group },
    ...group.modifiers.map((option) => ({ kind: 'option' as const, group, option })),
  ]);
  const soldOutOf = new Map(soldOut.map((row) => [row.modifierId, row.soldOut]));
  const priceNow = (id: string) =>
    id in draft.modifierPrices ? (draft.modifierPrices[id] ?? null) : saved.modifierPrice(id);

  const columns: Column<OptionRow>[] = [
    {
      key: 'name',
      header: t('branchPrices.columns.option'),
      cell: (row) =>
        row.kind === 'group' ? (
          <span className="text-text font-semibold">{localize(row.group.name, locale)}</span>
        ) : (
          <span className="text-text-muted ps-4">{localize(row.option.name, locale)}</span>
        ),
    },
    {
      key: 'shared',
      header: t('branchPrices.columns.sharedDelta'),
      align: 'end',
      cell: (row) => (row.kind === 'option' ? <Money amount={row.option.priceDelta} /> : null),
    },
    {
      key: 'working',
      header: canPrice ? t('branchPrices.columns.editable', { branch: branchName }) : branchName,
      align: 'end',
      cell: (row) => {
        if (row.kind === 'group') {
          return null;
        }
        const id = row.option.id;
        const price = priceNow(id);
        return (
          <div className="flex items-center justify-end gap-2">
            {id in draft.modifierPrices ? (
              <Badge tone="primary">{t('branchPrices.changed')}</Badge>
            ) : null}
            {canPrice ? (
              <MoneyInput
                className="w-40"
                label={t('branchPrices.priceLabel', {
                  name: localize(row.option.name, locale),
                  branch: branchName,
                })}
                hideLabel
                value={price}
                placeholder={t('branchPrices.sharedPrice')}
                onChange={(value) => {
                  onPrice(id, value);
                }}
              />
            ) : price === null ? (
              <span className="text-text-subtle">{t('branchPrices.sharedPrice')}</span>
            ) : (
              <Money amount={price} className="font-semibold" />
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: t('branchPrices.columns.soldOut'),
      cell: (row) =>
        row.kind === 'group' ? null : (
          <SoldOutControl
            name={localize(row.option.name, locale)}
            soldOut={soldOutOf.get(row.option.id) ?? null}
            canChange={canAvailability}
            isBusy={busyId === row.option.id}
            onMark={(until) => {
              onSoldOut(row.option.id, until);
            }}
            onReopen={() => {
              onSoldOut(row.option.id, null);
            }}
          />
        ),
    },
    ...others.map((other) => ({
      key: `branch-${other.id}`,
      header: other.name,
      align: 'end' as const,
      hideOnMobile: true,
      cell: (row: OptionRow) =>
        row.kind === 'group' ? null : (
          <OtherBranchValue
            cell={{
              price: other.saved.modifierPrice(row.option.id),
              isEnabled: true,
              soldOut:
                (other.menu?.modifiers ?? []).find((item) => item.modifierId === row.option.id)
                  ?.soldOut ?? null,
            }}
          />
        ),
    })),
  ];

  return (
    <DataTable
      label={t('branchPrices.tabs.options')}
      columns={columns}
      rows={rows}
      rowKey={(row) => (row.kind === 'group' ? row.group.id : row.option.id)}
      loading={loading}
      error={error}
      onRetry={onRetry}
      empty={empty}
    />
  );
}
