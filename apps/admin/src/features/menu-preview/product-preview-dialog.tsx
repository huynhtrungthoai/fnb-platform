import { useTranslation } from 'react-i18next';

import { formatMoney, formatNumber, localize, resolveLocale } from '@fnb/i18n';
import { Badge, Button, Dialog, Money } from '@fnb/ui-web';

import { useModifierGroupRule } from '../../lib/modifier-group-rule';
import { isSoldOutAt } from './menu-preview';

import type { MenuSnapshot } from '@fnb/contract';

export interface ProductPreviewDialogProps {
  product: MenuSnapshot['products'][number] | null;
  groups: MenuSnapshot['modifierGroups'];
  now: Date;
  onClose: () => void;
}

/** What the cashier picks from when adding a product: variants and option groups (MENU-41). */
export function ProductPreviewDialog({ product, groups, now, onClose }: ProductPreviewDialogProps) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const rule = useModifierGroupRule();
  if (!product) {
    return null;
  }
  const byId = new Map(groups.map((group) => [group.id, group]));
  const offered = product.modifierGroupIds.flatMap((id) => {
    const group = byId.get(id);
    return group ? [group] : [];
  });
  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title={localize(product.name, locale)}
      description={
        product.description ? localize(product.description, locale) : t('menuPreview.noDescription')
      }
      footer={<Button onClick={onClose}>{t('common:actions.close')}</Button>}
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-text-muted">
          {product.taxRatePercent === null
            ? t('menuPreview.taxBranch')
            : t('menuPreview.taxOwn', {
                rate: formatNumber(product.taxRatePercent, locale, { maximumFractionDigits: 2 }),
              })}
        </p>
        {product.variants.length > 0 ? (
          <section className="flex flex-col gap-2" aria-label={t('menuPreview.variants')}>
            <h3 className="text-text font-semibold">{t('menuPreview.variants')}</h3>
            <ul className="flex flex-col gap-1">
              {product.variants.map((variant) => (
                <li key={variant.id} className="flex items-center gap-2">
                  <span className="text-text grow">{localize(variant.name, locale)}</span>
                  {variant.isDefault ? <Badge>{t('menuPreview.default')}</Badge> : null}
                  <Money amount={variant.price} className="font-semibold" />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {offered.map((group) => (
          <section
            key={group.id}
            className="flex flex-col gap-2"
            aria-label={localize(group.name, locale)}
          >
            <h3 className="text-text flex flex-wrap items-center gap-2 font-semibold">
              {localize(group.name, locale)}
              <Badge tone={group.minSelect >= 1 ? 'warning' : 'neutral'}>
                {rule(group, { withOptions: false })}
              </Badge>
            </h3>
            <ul className="flex flex-col gap-1">
              {group.modifiers.map((option) => (
                <li key={option.id} className="flex items-center gap-2">
                  <span className="text-text grow">{localize(option.name, locale)}</span>
                  {isSoldOutAt(option.soldOut, now) ? (
                    <Badge tone="warning" icon="triangle-alert">
                      {t('branchPrices.soldOut.short')}
                    </Badge>
                  ) : null}
                  {option.isDefault ? <Badge>{t('menuPreview.default')}</Badge> : null}
                  <span className="text-text-muted tabular-nums">
                    {t('menuPreview.extra', { price: formatMoney(option.priceDelta, locale) })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {product.variants.length === 0 && offered.length === 0 ? (
          <p className="text-text-muted">{t('menuPreview.addsDirectly')}</p>
        ) : null}
      </div>
    </Dialog>
  );
}
