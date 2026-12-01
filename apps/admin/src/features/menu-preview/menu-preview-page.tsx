import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useMe, useMenuSnapshot } from '@fnb/api-client';
import { formatDateTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageHeader,
  Skeleton,
  Tabs,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { isSoldOutAt, previewSections, snapshotPriceRange } from './menu-preview';
import { ProductPreviewDialog } from './product-preview-dialog';

import type { MenuSnapshot } from '@fnb/contract';

type SnapshotProduct = MenuSnapshot['products'][number];

/**
 * MENU-41: the menu exactly as POS at the working branch receives it (the snapshot of MENU-40):
 * only what is shown and sold there, at the branch's prices, with today's sold-out marks.
 */
export function MenuPreviewPage() {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const me = useMe();
  const working = resolveWorkingAccess(me.data, useSelectedBranchId()).current;
  const snapshot = useMenuSnapshot(working?.branch.id ?? null);
  const [tab, setTab] = useState('');
  const [open, setOpen] = useState<SnapshotProduct | null>(null);
  const now = new Date();

  const header = (
    <PageHeader
      breadcrumb={[{ label: t('categories.crumb') }, { label: t('menuPreview.title') }]}
      title={t('menuPreview.title')}
      description={
        snapshot.data
          ? t('menuPreview.summary', {
              branch: working?.branch.name ?? '',
              version: snapshot.data.version,
              time: formatDateTime(snapshot.data.generatedAt, locale),
            })
          : t('menuPreview.summaryLoading')
      }
    />
  );

  if (snapshot.isError) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Card>
          <ErrorState onRetry={() => void snapshot.refetch()} />
        </Card>
      </div>
    );
  }
  if (!snapshot.data) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Skeleton shape="rect" />
      </div>
    );
  }
  const data = snapshot.data;
  const sections = previewSections(data);
  const active = sections.some((section) => section.category.id === tab)
    ? tab
    : (sections[0]?.category.id ?? '');

  const tile = (product: SnapshotProduct) => {
    const range = snapshotPriceRange(product);
    const isSoldOut = isSoldOutAt(product.soldOut, now);
    const name = localize(product.name, locale);
    return (
      <li key={product.id}>
        <Card className="flex h-full flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setOpen(product);
            }}
            className="text-text focus-visible:outline-ring rounded-sm text-start font-semibold hover:underline focus-visible:outline-2"
          >
            {name}
          </button>
          <span className="grow" />
          <span className="flex flex-wrap items-center justify-between gap-2">
            {range ? (
              <Money amount={range.min} to={range.max} className="text-text font-semibold" />
            ) : (
              <span className="text-text-muted">{t('products.openPrice')}</span>
            )}
            {isSoldOut ? (
              <Badge tone="warning" icon="triangle-alert">
                {t('branchPrices.soldOut.short')}
              </Badge>
            ) : product.kind === 'addon' ? (
              <Badge>{t('products.kind.addon')}</Badge>
            ) : null}
          </span>
        </Card>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {header}
      <p role="note" className="text-text-muted flex items-start gap-2 text-sm">
        <Icon name="info" size={16} className="mt-0.5" />
        {t('menuPreview.note')}
      </p>
      {sections.length === 0 ? (
        <Card>
          <EmptyState
            title={t('menuPreview.empty.title')}
            description={t('menuPreview.empty.description')}
          />
        </Card>
      ) : (
        <Tabs
          label={t('menuPreview.categories')}
          value={active}
          onChange={setTab}
          items={sections.map((section) => ({
            value: section.category.id,
            label: localize(section.category.name, locale),
            content: (
              <div className="flex flex-col gap-4">
                {section.blocks.map((block) => (
                  <section
                    key={block.category.id}
                    aria-label={localize(block.category.name, locale)}
                    className="flex flex-col gap-2"
                  >
                    {block.category.parentId ? (
                      <h2 className="text-text-muted text-sm font-semibold">
                        {localize(block.category.name, locale)}
                      </h2>
                    ) : null}
                    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                      {block.products.map(tile)}
                    </ul>
                  </section>
                ))}
              </div>
            ),
          }))}
        />
      )}
      <ProductPreviewDialog
        product={open}
        groups={data.modifierGroups}
        now={now}
        onClose={() => {
          setOpen(null);
        }}
      />
    </div>
  );
}
