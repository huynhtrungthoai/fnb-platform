import { useTranslation } from 'react-i18next';

import { Money } from '@fnb/ui-web';

import type { SoldOut } from '@fnb/contract';

/** How another branch sells one item, as read-only text (TD3 columns of other branches). */
export interface OtherBranchCell {
  /** The branch's own price; null: the shared one. */
  price: number | null;
  /** False: not sold there. */
  isEnabled: boolean;
  soldOut: SoldOut | null;
  /** The item has no price of its own here (a product priced by its variants or at sale). */
  hasNoPrice?: boolean;
}

/** One read-only cell of another branch. */
export function OtherBranchValue({ cell }: { cell: OtherBranchCell }) {
  const { t } = useTranslation('menu');
  if (!cell.isEnabled) {
    return <span className="text-text-muted">{t('branchPrices.notSold')}</span>;
  }
  return (
    <span className="flex flex-col items-end">
      {cell.hasNoPrice ? null : cell.price === null ? (
        <span className="text-text-subtle">{t('branchPrices.sharedPrice')}</span>
      ) : (
        <Money amount={cell.price} className="font-semibold" />
      )}
      {cell.soldOut ? (
        <span className="text-warning-text text-xs">{t('branchPrices.soldOut.short')}</span>
      ) : null}
    </span>
  );
}
