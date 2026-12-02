import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatMoney, localize, resolveLocale } from '@fnb/i18n';
import { isLineEditable } from '@fnb/pos-core';
import { CartLine, EmptyState, Money } from '@fnb/ui-pos';

import { NoteDialog } from './note-dialog';

import type { DraftOrder } from './draft-store';
import type { OrderLine } from '@fnb/contract';
import type { OrderTotals } from '@fnb/pos-core';
import type { ReactNode } from 'react';

export interface CartPanelProps {
  draft: DraftOrder;
  totals: OrderTotals;
  onQuantity: (lineId: string, quantity: number) => void;
  onRemove: (lineId: string) => void;
  onNote: (lineId: string, note: string | null) => void;
  onEditOptions?: (line: OrderLine) => void;
  onDiscount?: (line: OrderLine) => void;
  /** Rows under the lines: discounts, customer, guests. */
  extra?: ReactNode;
  /** Part of the order is paid: nothing can change any more (12, "Quy tắc nghiệp vụ"). */
  isLocked?: boolean;
}

/** Text of a line's variant and options, as printed on the cart. */
export function lineDetails(line: OrderLine, locale: 'vi' | 'en'): string {
  const parts: string[] = [];
  if (line.variantName) {
    parts.push(localize(line.variantName, locale));
  }
  for (const modifier of line.modifiers) {
    const name = localize(modifier.name, locale);
    parts.push(modifier.quantity > 1 ? `${name} ×${String(modifier.quantity)}` : name);
  }
  return parts.join(', ');
}

/** The cart of the sale screen: lines, then the totals (mockup `pos-sale`). */
export function CartPanel({
  draft,
  totals,
  onQuantity,
  onRemove,
  onNote,
  onEditOptions,
  onDiscount,
  extra,
  isLocked = false,
}: CartPanelProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const [noteLine, setNoteLine] = useState<OrderLine | null>(null);
  const lineTotals = new Map(totals.lines.map((line) => [line.lineId, line]));
  const discount = totals.itemDiscount + totals.orderDiscount + totals.promotionDiscount;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {draft.cart.lines.length === 0 ? (
        <EmptyState title={t('sale.emptyTitle')} description={t('sale.emptyHint')} />
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto px-4">
          {draft.cart.lines.map((line) => {
            const amounts = lineTotals.get(line.id);
            const details = lineDetails(line, locale);
            return (
              <CartLine
                key={line.id}
                line={{
                  id: line.id,
                  name: localize(line.name, locale),
                  ...(details ? { details } : {}),
                  note: line.note,
                  quantity: line.quantity,
                  amount: amounts?.net ?? amounts?.gross ?? 0,
                  discountText:
                    (amounts?.itemDiscount ?? 0) > 0
                      ? t('sale.lineDiscount', {
                          amount: formatMoney(amounts?.itemDiscount ?? 0, locale),
                        })
                      : null,
                  isEditable: !isLocked && isLineEditable(line),
                }}
                onQty={(quantity) => {
                  onQuantity(line.id, quantity);
                }}
                onRemove={() => {
                  onRemove(line.id);
                }}
                onNote={() => {
                  setNoteLine(line);
                }}
                {...(onEditOptions
                  ? {
                      onEditOptions: () => {
                        onEditOptions(line);
                      },
                    }
                  : {})}
                {...(onDiscount
                  ? {
                      onDiscount: () => {
                        onDiscount(line);
                      },
                    }
                  : {})}
              />
            );
          })}
        </ul>
      )}
      <div className="border-border flex flex-col gap-1 border-t px-4 py-3">
        {extra}
        <div className="text-text-muted flex justify-between">
          <span>{t('sale.subtotal')}</span>
          <Money amount={totals.itemsGross} />
        </div>
        {discount > 0 ? (
          <div className="text-success-text flex justify-between">
            <span>{t('sale.discount')}</span>
            <Money amount={-discount} />
          </div>
        ) : null}
        {totals.serviceCharge > 0 ? (
          <div className="text-text-muted flex justify-between">
            <span>{t('sale.serviceCharge')}</span>
            <Money amount={totals.serviceCharge} />
          </div>
        ) : null}
        {totals.surchargeTotal > 0 ? (
          <div className="text-text-muted flex justify-between">
            <span>{t('sale.surcharges')}</span>
            <Money amount={totals.surchargeTotal} />
          </div>
        ) : null}
        <div className="flex justify-between text-xl font-bold">
          <span>{t('sale.total')}</span>
          <Money amount={totals.total} />
        </div>
      </div>
      {noteLine ? (
        <NoteDialog
          open
          title={t('sale.noteFor', { name: localize(noteLine.name, locale) })}
          initial={noteLine.note}
          onClose={() => {
            setNoteLine(null);
          }}
          onSave={(note) => {
            onNote(noteLine.id, note);
            setNoteLine(null);
          }}
        />
      ) : null}
    </div>
  );
}
