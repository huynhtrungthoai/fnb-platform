import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, formatMoney, resolveLocale } from '@fnb/i18n';
import { createMenuIndex, getProductQuantity } from '@fnb/pos-core';
import {
  ActionBar,
  Button,
  CategoryTabs,
  ConfirmDialog,
  DangerButton,
  Dialog,
  EmptyState,
  Input,
  Money,
  ProductTile,
  SegmentedControl,
  toast,
} from '@fnb/ui-pos';

import { api } from '../../lib/api';
import { useStore } from '../../lib/store';
import { PosScreen } from '../shell/pos-screen';
import { snapshotStore } from '../sync/snapshot-store';
import { CartPanel } from './cart-panel';
import {
  addProductWithDefaults,
  changeLineNote,
  changeLineQuantity,
  changeOrderType,
  draftStore,
  draftTotals,
  removeCartLine,
  resetDraft,
} from './draft-store';
import { listSaleProducts } from './menu-view';

import type { OrderType } from '@fnb/contract';

/** "All" tab of the category bar. */
const ALL = 'all';
const ORDER_TYPES: readonly OrderType[] = ['dine_in', 'takeaway', 'delivery'];

/**
 * Sale screen (POS-01, mockups `pos-sale` and `pos-handheld-sale`): product grid on the left and
 * the cart on the right on a tablet; on a handheld (or a narrow screen) the cart opens from a
 * bar at the bottom (D-35).
 */
export function SalePage() {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const snapshot = useStore(snapshotStore);
  const draft = useStore(draftStore);
  const [categoryId, setCategoryId] = useState<string>(ALL);
  const [search, setSearch] = useState('');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);

  const menu = useMemo(() => (snapshot ? createMenuIndex(snapshot.menu) : null), [snapshot]);
  const categories = useMemo(
    () => [
      { id: ALL, label: t('sale.allCategories') },
      ...[...(snapshot?.menu.categories ?? [])]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((category) => ({ id: category.id, label: localize(category.name, locale) })),
    ],
    [snapshot, locale, t],
  );
  const products = listSaleProducts(snapshot?.menu ?? null, menu, {
    categoryId: categoryId === ALL ? null : categoryId,
    search,
    locale,
    now: new Date(),
  });
  const totals = draftTotals(draft, snapshot);
  const itemCount = draft.cart.lines.reduce((sum, line) => sum + line.quantity, 0);

  const tapProduct = (productId: string) => {
    const entry = products.find((item) => item.product.id === productId);
    if (!entry || !menu) {
      return;
    }
    const result = addProductWithDefaults(menu, entry.product, entry.needsPicker);
    if (!result.ok) {
      toast({ tone: 'danger', message: t('sale.cannotAdd', { name: entry.name }) });
    }
  };

  const cart = (
    <CartPanel
      draft={draft}
      totals={totals}
      onQuantity={(lineId, quantity) => {
        changeLineQuantity(lineId, quantity);
      }}
      onRemove={(lineId) => {
        removeCartLine(lineId);
      }}
      onNote={(lineId, note) => {
        changeLineNote(lineId, note);
      }}
    />
  );

  const actionBar = (
    <ActionBar
      start={
        <DangerButton
          icon="trash"
          disabled={draft.cart.lines.length === 0}
          onClick={() => {
            setIsDiscardOpen(true);
          }}
        >
          {t('sale.discard')}
        </DangerButton>
      }
      end={
        // TODO(M3-21): open the payment screen.
        <Button variant="primary" disabled trailing={<Money amount={totals.total} />}>
          {t('sale.pay')}
        </Button>
      }
    />
  );

  return (
    <PosScreen actionBar={actionBar}>
      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              label={t('sale.orderType')}
              value={draft.orderType}
              options={ORDER_TYPES.map((value) => ({
                value,
                label: t(`sale.orderTypes.${value}`),
                icon: value === 'dine_in' ? 'dine-in' : value,
              }))}
              onChange={changeOrderType}
            />
            <div className="min-w-48 flex-1">
              <Input label={t('sale.search')} value={search} type="search" onChange={setSearch} />
            </div>
          </div>
          {search.trim() === '' ? (
            <CategoryTabs
              label={t('sale.categories')}
              items={categories}
              value={categoryId}
              onChange={setCategoryId}
            />
          ) : null}
          {!snapshot ? (
            <EmptyState title={t('sale.noMenu')} description={t('sale.noMenuHint')} />
          ) : products.length === 0 ? (
            <EmptyState title={t('sale.noProducts')} />
          ) : (
            <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
              {products.map((entry) => (
                <ProductTile
                  key={entry.product.id}
                  product={{
                    id: entry.product.id,
                    name: entry.name,
                    priceText:
                      entry.price === null
                        ? t('sale.openPrice')
                        : entry.isFromPrice
                          ? t('sale.fromPrice', { price: formatMoney(entry.price, locale) })
                          : formatMoney(entry.price, locale),
                    imageUrl: entry.product.imageMediaId
                      ? api.media.contentUrl(entry.product.imageMediaId, 'thumb')
                      : null,
                    isSoldOut: entry.isSoldOut,
                  }}
                  qty={getProductQuantity(draft.cart, entry.product.id)}
                  onTap={tapProduct}
                />
              ))}
            </div>
          )}
          <div className="lg:hidden">
            <Button
              variant="primary"
              fullWidth
              icon="receipt"
              disabled={itemCount === 0}
              trailing={<Money amount={totals.total} />}
              onClick={() => {
                setIsCartOpen(true);
              }}
            >
              {t('sale.cartSummary', { count: String(itemCount) })}
            </Button>
          </div>
        </section>
        <aside className="border-border bg-bg hidden w-96 flex-col border-l lg:flex">
          <header className="border-border flex flex-col border-b px-4 py-3">
            <span className="text-lg font-bold">
              {t('sale.newOrder', { type: t(`sale.orderTypes.${draft.orderType}`) })}
            </span>
            <span className="text-text-muted text-sm">{t('sale.queueHint')}</span>
          </header>
          {cart}
        </aside>
      </div>
      <Dialog
        open={isCartOpen}
        onClose={() => {
          setIsCartOpen(false);
        }}
        title={t('sale.newOrder', { type: t(`sale.orderTypes.${draft.orderType}`) })}
        size="lg"
      >
        <div className="flex flex-col">{cart}</div>
      </Dialog>
      <ConfirmDialog
        open={isDiscardOpen}
        tone="danger"
        title={t('sale.discardTitle')}
        description={t('sale.discardHint')}
        confirmLabel={t('sale.discard')}
        confirmIcon="trash"
        onClose={() => {
          setIsDiscardOpen(false);
        }}
        onConfirm={() => {
          resetDraft();
          setIsDiscardOpen(false);
        }}
      />
    </PosScreen>
  );
}
