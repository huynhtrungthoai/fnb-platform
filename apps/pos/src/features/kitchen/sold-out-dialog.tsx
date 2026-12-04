import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useMenuSnapshot, useSetSoldOut } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import { createKitchenRouter } from '@fnb/pos-core';
import { Badge, Button, Dialog, EmptyState, Input, Skeleton, toast } from '@fnb/ui-pos';

import { useApiErrorMessage } from '../../lib/error-message';
import { useStore } from '../../lib/store';
import { deviceStore } from '../device/device-store';
import { snapshotStore } from '../sync/snapshot-store';

export interface SoldOutDialogProps {
  /** Stations whose products are listed (the station tab of the board, or every screen station). */
  stationIds: readonly string[];
  onClose: () => void;
}

/**
 * KDS-26: the kitchen marks a product sold out, or sells it again, right from its screen. Lists
 * the products routed to the shown stations, with the live state of the branch menu; uses the
 * branch menu's sold-out calls (`menu.availability`, M2-07) until the next business day.
 */
export function SoldOutDialog({ stationIds, onClose }: SoldOutDialogProps) {
  const { t, i18n } = useTranslation('kitchen');
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const device = useStore(deviceStore);
  const snapshot = useStore(snapshotStore);
  const branchId = device?.branchId ?? null;
  const menu = useMenuSnapshot(branchId);
  const setSoldOut = useSetSoldOut();
  const [search, setSearch] = useState('');

  const categories = new Map((menu.data?.categories ?? []).map((item) => [item.id, item]));
  const router = createKitchenRouter(snapshot?.kitchen ?? { stations: [], routes: [] }, {
    categoryOf: (productId) =>
      menu.data?.products.find((product) => product.id === productId)?.categoryId ?? null,
    parentOf: (categoryId) => categories.get(categoryId)?.parentId ?? null,
  });
  const needle = search.trim().toLowerCase();
  const products = (menu.data?.products ?? []).filter((product) => {
    const stationId = router.stationOf(product.id);
    return (
      stationId !== null &&
      stationIds.includes(stationId) &&
      (needle === '' ||
        product.nameSearch.includes(needle) ||
        localize(product.name, locale).toLowerCase().includes(needle))
    );
  });

  const toggle = (productId: string, name: string, isSoldOut: boolean) => {
    if (!branchId) {
      return;
    }
    const input = { productIds: [productId], modifierIds: [] };
    setSoldOut.mutate(
      isSoldOut
        ? { branchId, isSoldOut: true, input: { ...input, until: 'next_business_day' } }
        : { branchId, isSoldOut: false, input },
      {
        onSuccess: () => {
          toast({
            tone: 'success',
            message: isSoldOut ? t('soldOut.doneOut', { name }) : t('soldOut.doneBack', { name }),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('soldOut.title')}
      description={t('soldOut.description')}
      size="lg"
      footer={<Button onClick={onClose}>{t('soldOut.close')}</Button>}
    >
      <div className="flex flex-col gap-3">
        <Input label={t('soldOut.search')} value={search} onChange={setSearch} />
        {menu.isPending ? (
          <Skeleton shape="rect" />
        ) : products.length === 0 ? (
          <EmptyState title={t('soldOut.empty')} />
        ) : (
          <ul className="flex flex-col gap-2">
            {products.map((product) => {
              const name = localize(product.name, locale);
              const isOut = product.soldOut !== null;
              return (
                <li
                  key={product.id}
                  className="border-border flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <span className="flex items-center gap-2 text-lg font-semibold">
                    {name}
                    {isOut ? (
                      <Badge tone="danger" icon="ban">
                        {t('soldOut.soldOut')}
                      </Badge>
                    ) : null}
                  </span>
                  <Button
                    icon={isOut ? 'check' : 'ban'}
                    disabled={setSoldOut.isPending}
                    onClick={() => {
                      toggle(product.id, name, !isOut);
                    }}
                  >
                    {isOut ? t('soldOut.markBack', { name }) : t('soldOut.markOut', { name })}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
