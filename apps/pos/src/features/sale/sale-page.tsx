import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, formatMoney, resolveLocale } from '@fnb/i18n';
import {
  createMenuIndex,
  getDefaultSelection,
  getProductQuantity,
  requiresPicker,
} from '@fnb/pos-core';
import {
  ActionBar,
  Button,
  Can,
  CategoryTabs,
  ConfirmDialog,
  DangerButton,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  Money,
  ProductTile,
  SegmentedControl,
  toast,
} from '@fnb/ui-pos';

import { api } from '../../lib/api';
import { useStore } from '../../lib/store';
import { useApproval } from '../approval/use-approval';
import { deviceStore } from '../device/device-store';
import { discardDraft } from '../orders/order-commands';
import { sessionStore } from '../session/session-store';
import { PosScreen } from '../shell/pos-screen';
import { snapshotStore } from '../sync/snapshot-store';
import { CartPanel } from './cart-panel';
import { CustomerDialog } from './customer-dialog';
import { DiscountDialog, discountPercent } from './discount-dialog';
import {
  addProductWithDefaults,
  addSelection,
  changeCustomer,
  changeLineDiscount,
  changeOrderDiscount,
  changeSurcharges,
  changeLineNote,
  changeLineQuantity,
  changeOrderType,
  draftStore,
  replaceSelection,
  draftTotals,
  removeCartLine,
  resetDraft,
} from './draft-store';
import { listSaleProducts } from './menu-view';
import { OpenPriceDialog } from './open-price-dialog';
import { ParkedDialog } from './parked-dialog';
import { discardParked, loadParked, parkDraft, parkedStore, resumeDraft } from './parked-drafts';
import { ProductPicker } from './product-picker';
import { SurchargeDialog } from './surcharge-dialog';

import type { OrderCommandContext } from '../orders/order-commands';
import type { DiscountChoice } from './discount-dialog';
import type { OrderLine, OrderType } from '@fnb/contract';
import type { MenuProduct } from '@fnb/pos-core';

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
  const navigate = useNavigate();
  const locale = resolveLocale(i18n.language);
  const snapshot = useStore(snapshotStore);
  const draft = useStore(draftStore);
  const [categoryId, setCategoryId] = useState<string>(ALL);
  const [search, setSearch] = useState('');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isCustomerOpen, setIsCustomerOpen] = useState(false);
  const [isParkedOpen, setIsParkedOpen] = useState(false);
  const [parkedToDiscard, setParkedToDiscard] = useState<string | null>(null);
  const [openPriceProduct, setOpenPriceProduct] = useState<MenuProduct | null>(null);
  const [picker, setPicker] = useState<{ product: MenuProduct; line: OrderLine | null } | null>(
    null,
  );
  const [isBusy, setIsBusy] = useState(false);
  const [discountTarget, setDiscountTarget] = useState<OrderLine | 'order' | null>(null);
  const [isSurchargeOpen, setIsSurchargeOpen] = useState(false);
  const approval = useApproval();
  const parked = useStore(parkedStore);
  const device = useStore(deviceStore);
  const session = useStore(sessionStore);

  useEffect(() => {
    void loadParked();
  }, []);

  const context: OrderCommandContext = {
    snapshot,
    deviceCode: device?.code ?? '',
    actorUserId: session?.userId ?? '',
  };

  /** Runs a step that writes to the outbox; the buttons stay disabled meanwhile. */
  const run = async (step: () => Promise<unknown>) => {
    setIsBusy(true);
    try {
      await step();
    } catch {
      toast({ tone: 'danger', message: t('sale.saveFailed') });
    } finally {
      setIsBusy(false);
    }
  };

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
    const product = entry.product;
    const hasChoices =
      (product.variants ?? []).length > 1 || (product.modifierGroupIds ?? []).length > 0;
    if (product.kind === 'open_price' && !hasChoices) {
      setOpenPriceProduct(product);
      return;
    }
    if (entry.needsPicker) {
      setPicker({ product, line: null });
      return;
    }
    const result = addProductWithDefaults(menu, product, false);
    if (!result.ok) {
      toast({ tone: 'danger', message: t('sale.cannotAdd', { name: entry.name }) });
    }
  };

  const lineTotalsById = new Map(totals.lines.map((line) => [line.lineId, line]));
  const discountBase =
    discountTarget === 'order'
      ? totals.subtotal
      : discountTarget
        ? (lineTotalsById.get(discountTarget.id)?.gross ?? 0)
        : 0;

  /** POS-10, 11: applies the discount, after an approval when above the person's limit. */
  const applyDiscount = (target: OrderLine | 'order', choice: DiscountChoice) => {
    const percent = discountPercent(choice.discount, discountBase);
    const requirement = {
      permission:
        target === 'order' ? ('order.discount_order' as const) : ('order.discount_item' as const),
      limit: { kind: 'maxDiscountPercent' as const, value: percent },
    };
    setDiscountTarget(null);
    approval.request(
      requirement,
      t('discount.approvalAction', { percent: String(Math.round(percent * 100) / 100) }),
      (approverUserId) => {
        const applied = { ...choice, approverUserId };
        if (target === 'order') {
          changeOrderDiscount(applied);
        } else {
          changeLineDiscount(target.id, applied);
        }
      },
    );
  };

  const cart = (
    <CartPanel
      draft={draft}
      isLocked={draft.payments.length > 0}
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
      onDiscount={(line) => {
        setDiscountTarget(line);
      }}
      onEditOptions={(line) => {
        const product = menu?.products.get(line.productId);
        if (product && requiresPicker(product)) {
          setPicker({ product, line });
        }
      }}
      extra={
        <div className="flex items-center justify-between gap-3 pb-2">
          <span className="text-text-muted truncate text-sm">
            {draft.customerName ?? draft.customerPhone ?? t('customer.none')}
            {draft.guestCount
              ? ` · ${t('customer.guestCount', { count: String(draft.guestCount) })}`
              : ''}
          </span>
          <span className="flex gap-2">
            <Button
              size="md"
              icon="plus"
              onClick={() => {
                setIsSurchargeOpen(true);
              }}
            >
              {t('surcharge.button')}
            </Button>
            <Button
              size="md"
              icon="user-plus"
              onClick={() => {
                setIsCustomerOpen(true);
              }}
            >
              {t('customer.button')}
            </Button>
          </span>
        </div>
      }
    />
  );

  const actionBar = (
    <ActionBar
      start={
        <>
          <DangerButton
            icon="trash"
            disabled={draft.cart.lines.length === 0 || isBusy}
            onClick={() => {
              setIsDiscardOpen(true);
            }}
          >
            {t('sale.discard')}
          </DangerButton>
          <Button
            icon="inbox"
            disabled={draft.cart.lines.length === 0 || isBusy}
            onClick={() => {
              void run(async () => {
                if (await parkDraft(context)) {
                  toast({ tone: 'success', message: t('parked.saved') });
                }
              });
            }}
          >
            {t('parked.park')}
          </Button>
          <Button
            icon="percent"
            disabled={draft.cart.lines.length === 0 || isBusy}
            onClick={() => {
              setDiscountTarget('order');
            }}
          >
            {t('discount.orderButton')}
          </Button>
          <IconButton
            icon="list"
            variant="outline"
            label={t('parked.title')}
            badge={parked.length > 0 ? parked.length : undefined}
            onClick={() => {
              setIsParkedOpen(true);
            }}
          />
        </>
      }
      end={
        // M7-09: staff without `payment.take` take orders and park them; the cashier collects.
        <Can permission="payment.take">
          <Button
            variant="primary"
            disabled={draft.cart.lines.length === 0 || isBusy}
            trailing={<Money amount={totals.total} />}
            onClick={() => {
              void navigate({ to: '/payment' });
            }}
          >
            {t('sale.pay')}
          </Button>
        </Can>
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
          const current = draft;
          setIsDiscardOpen(false);
          void run(async () => {
            await discardDraft(current, context);
            resetDraft();
          });
        }}
      />
      <ConfirmDialog
        open={parkedToDiscard !== null}
        tone="danger"
        title={t('sale.discardTitle')}
        description={t('sale.discardHint')}
        confirmLabel={t('sale.discard')}
        confirmIcon="trash"
        onClose={() => {
          setParkedToDiscard(null);
        }}
        onConfirm={() => {
          const id = parkedToDiscard;
          setParkedToDiscard(null);
          if (id) {
            void run(() => discardParked(id, context));
          }
        }}
      />
      {isCustomerOpen ? (
        <CustomerDialog
          draft={draft}
          onClose={() => {
            setIsCustomerOpen(false);
          }}
          onSave={(customer) => {
            changeCustomer(customer);
            setIsCustomerOpen(false);
          }}
        />
      ) : null}
      {isParkedOpen ? (
        <ParkedDialog
          drafts={parked}
          totalOf={(item) => draftTotals(item, snapshot)}
          onClose={() => {
            setIsParkedOpen(false);
          }}
          onResume={(id) => {
            setIsParkedOpen(false);
            void run(() => resumeDraft(id, context));
          }}
          onDiscard={(id) => {
            setParkedToDiscard(id);
          }}
        />
      ) : null}
      {discountTarget ? (
        <DiscountDialog
          title={
            discountTarget === 'order'
              ? t('discount.orderTitle')
              : t('discount.lineTitle', { name: localize(discountTarget.name, locale) })
          }
          base={discountBase}
          current={
            discountTarget === 'order'
              ? (draft.orderDiscount?.discount ?? null)
              : (draft.cart.lines.find((line) => line.id === discountTarget.id)?.discount ?? null)
          }
          reasons={(snapshot?.reasons ?? []).filter((reason) => reason.kind === 'discount')}
          onClose={() => {
            setDiscountTarget(null);
          }}
          onApply={(choice) => {
            applyDiscount(discountTarget, choice);
          }}
          onRemove={() => {
            if (discountTarget === 'order') {
              changeOrderDiscount(null);
            } else {
              changeLineDiscount(discountTarget.id, null);
            }
            setDiscountTarget(null);
          }}
        />
      ) : null}
      {isSurchargeOpen ? (
        <SurchargeDialog
          surcharges={draft.surcharges}
          onClose={() => {
            setIsSurchargeOpen(false);
          }}
          onChange={changeSurcharges}
        />
      ) : null}
      {approval.dialog}
      {picker && menu ? (
        <ProductPicker
          menu={menu}
          product={picker.product}
          line={picker.line}
          notePresets={snapshot?.menu.notePresets ?? []}
          onClose={() => {
            setPicker(null);
          }}
          onConfirm={(selection) => {
            const done = picker.line
              ? replaceSelection(menu, picker.line, selection)
              : addSelection(menu, selection);
            if (done) {
              setPicker(null);
            }
          }}
        />
      ) : null}
      {openPriceProduct && menu ? (
        <OpenPriceDialog
          productName={localize(openPriceProduct.name, locale)}
          onClose={() => {
            setOpenPriceProduct(null);
          }}
          onAdd={(price) => {
            addSelection(menu, {
              ...getDefaultSelection(menu, openPriceProduct, new Date()),
              openPrice: price,
            });
            setOpenPriceProduct(null);
          }}
        />
      ) : null}
    </PosScreen>
  );
}
