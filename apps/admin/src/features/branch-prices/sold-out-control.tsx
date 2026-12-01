import { useTranslation } from 'react-i18next';

import { formatDateTime, resolveLocale } from '@fnb/i18n';
import { Badge, Button, Menu } from '@fnb/ui-web';

import type { SoldOut } from '@fnb/contract';

export interface SoldOutControlProps {
  /** Name of the product or option, for the button labels. */
  name: string;
  soldOut: SoldOut | null;
  /** May mark sold out and reopen (`menu.availability`); otherwise only the mark shows. */
  canChange: boolean;
  isBusy: boolean;
  onMark: (until: 'next_business_day' | 'manual') => void;
  onReopen: () => void;
}

/** Sold-out state of one item at the working branch (MENU-24, 32), with its quick actions. */
export function SoldOutControl({
  name,
  soldOut,
  canChange,
  isBusy,
  onMark,
  onReopen,
}: SoldOutControlProps) {
  const { t, i18n } = useTranslation('menu');
  const locale = resolveLocale(i18n.language);
  if (soldOut) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone="warning" icon="triangle-alert">
          {soldOut.until
            ? t('branchPrices.soldOut.until', { time: formatDateTime(soldOut.until, locale) })
            : t('branchPrices.soldOut.manual')}
        </Badge>
        {canChange ? (
          <Button
            size="sm"
            icon="restore"
            loading={isBusy}
            onClick={onReopen}
            aria-label={t('branchPrices.soldOut.reopenLabel', { name })}
          >
            {t('branchPrices.soldOut.reopen')}
          </Button>
        ) : null}
      </span>
    );
  }
  if (!canChange) {
    return null;
  }
  return (
    <Menu
      align="start"
      trigger={
        <Button
          size="sm"
          variant="ghost"
          icon="ban"
          disabled={isBusy}
          aria-label={t('branchPrices.soldOut.markLabel', { name })}
        >
          {t('branchPrices.soldOut.mark')}
        </Button>
      }
      items={[
        {
          key: 'day',
          label: t('branchPrices.soldOut.untilNextDay'),
          onSelect: () => {
            onMark('next_business_day');
          },
        },
        {
          key: 'manual',
          label: t('branchPrices.soldOut.untilReopened'),
          onSelect: () => {
            onMark('manual');
          },
        },
      ]}
    />
  );
}
