import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

/** What a product tile shows, already in the current language. */
export interface ProductView {
  id: string;
  name: string;
  /** Price text, for example "45.000 ₫" or "Từ 45.000 ₫". */
  priceText: string;
  /** Image URL; a neutral placeholder without one. */
  imageUrl?: string | null;
  isSoldOut?: boolean;
}

export interface ProductTileProps {
  product: ProductView;
  /** Quantity already in the order; marks the tile when above 0. */
  qty?: number;
  onTap: (id: string) => void;
}

/** A product of the sale grid with a 1:1 image (POS-01). Sold-out tiles are dimmed and inert. */
export function ProductTile({ product, qty = 0, onTap }: ProductTileProps) {
  const { t } = useTranslation('common');
  const isSoldOut = product.isSoldOut ?? false;
  return (
    <button
      type="button"
      disabled={isSoldOut}
      onClick={() => {
        onTap(product.id);
      }}
      aria-label={
        qty > 0 ? t('posUi.product.inCart', { name: product.name, qty: String(qty) }) : product.name
      }
      className={cn(
        'bg-bg relative flex flex-col overflow-hidden rounded-lg border-2 text-left',
        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        'active:bg-bg-muted disabled:opacity-50',
        qty > 0 ? 'border-primary' : 'border-border',
      )}
    >
      <span className="bg-bg-muted text-text-subtle flex aspect-square w-full items-center justify-center">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <Icon name="dine-in" size={24} />
        )}
      </span>
      {isSoldOut ? (
        <span className="bg-bg text-text-muted absolute top-2 left-2 rounded-full px-2 text-xs font-bold">
          {t('posUi.product.soldOut')}
        </span>
      ) : null}
      {qty > 0 ? (
        <span className="bg-primary text-primary-fg absolute top-2 right-2 inline-flex min-w-8 items-center justify-center rounded-full px-2 text-base font-bold tabular-nums">
          {qty}
        </span>
      ) : null}
      <span className="flex flex-col gap-1 p-2">
        <span className="line-clamp-2 text-base font-semibold">{product.name}</span>
        <span className="text-text-muted text-sm tabular-nums">{product.priceText}</span>
      </span>
    </button>
  );
}
