import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { Button, DateTime, Dialog, EmptyState, IconButton, Money } from '@fnb/ui-pos';

import type { DraftOrder } from './draft-schema';
import type { OrderTotals } from '@fnb/pos-core';

export interface ParkedDialogProps {
  drafts: readonly DraftOrder[];
  totalOf: (draft: DraftOrder) => OrderTotals;
  onClose: () => void;
  onResume: (id: string) => void;
  onDiscard: (id: string) => void;
}

/** Orders in progress on this device (POS-05): open one again or throw it away. */
export function ParkedDialog({ drafts, totalOf, onClose, onResume, onDiscard }: ParkedDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  return (
    <Dialog open onClose={onClose} title={t('parked.title')} size="md">
      {drafts.length === 0 ? (
        <EmptyState title={t('parked.empty')} />
      ) : (
        <ul className="flex flex-col gap-2">
          {drafts.map((draft) => {
            const names = draft.cart.lines.map((line) => localize(line.name, locale)).join(', ');
            return (
              <li
                key={draft.id}
                className="border-border flex items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="font-semibold">
                    {draft.customerName ?? t(`sale.orderTypes.${draft.orderType}`)}
                    {draft.invoiceNumber ? ` · ${draft.invoiceNumber}` : ''}
                  </span>
                  <span className="text-text-muted truncate text-sm">{names}</span>
                  <span className="text-text-muted text-sm">
                    <DateTime value={draft.updatedAt} />
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Money amount={totalOf(draft).total} className="font-semibold" />
                  <IconButton
                    icon="trash"
                    size="md"
                    variant="outline"
                    label={t('parked.discard', { name: names })}
                    onClick={() => {
                      onDiscard(draft.id);
                    }}
                  />
                  <Button
                    size="md"
                    onClick={() => {
                      onResume(draft.id);
                    }}
                  >
                    {t('parked.open')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
