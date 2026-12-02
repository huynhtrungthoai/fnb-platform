import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';
import { Money } from './money';
import { QuantityStepper } from './quantity-stepper';

/** One cart line as shown, already in the current language. */
export interface CartLineView {
  id: string;
  name: string;
  /** Variant and options, for example "Size L · Sốt cay · Thêm phô mai x2". */
  details?: string;
  note?: string | null;
  quantity: number;
  /** Line amount after its own discount. */
  amount: number;
  /** Discount shown under the line, for example "Giảm 10%". */
  discountText?: string | null;
  /** Lines not sent to the kitchen can still change (POS-04, POS-20). */
  isEditable: boolean;
  /** Text of the status of a sent line, for example "Đã gửi bếp". */
  statusText?: string;
}

export interface CartLineProps {
  line: CartLineView;
  onQty: (quantity: number) => void;
  onNote?: () => void;
  onRemove?: () => void;
  /** Reopens the modifier dialog on the line (POS-04). */
  onEditOptions?: () => void;
  onDiscount?: () => void;
  maxQuantity?: number;
}

/** A line of the order: name, options, note, quantity and amount (POS-03, 04). */
export function CartLine({
  line,
  onQty,
  onNote,
  onRemove,
  onEditOptions,
  onDiscount,
  maxQuantity = 999,
}: CartLineProps) {
  const { t } = useTranslation('common');
  const smallAction = cn(
    'h-touch-min text-text-muted inline-flex items-center gap-1 rounded-sm px-2 text-sm font-medium',
    'active:bg-bg-muted focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
  );
  return (
    <li className="border-border flex flex-col gap-1 border-b py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-base font-semibold">{line.name}</span>
          {line.details ? <span className="text-text-muted text-sm">{line.details}</span> : null}
          {line.note ? (
            <span className="text-text-muted flex items-center gap-1 text-sm italic">
              <Icon name="note" size={16} />
              {line.note}
            </span>
          ) : null}
          {line.discountText ? (
            <span className="text-success-text text-sm">{line.discountText}</span>
          ) : null}
          {line.statusText ? (
            <span className="text-info-text text-sm font-medium">{line.statusText}</span>
          ) : null}
        </div>
        <Money amount={line.amount} className="text-base font-semibold" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <QuantityStepper
          value={line.quantity}
          min={1}
          max={maxQuantity}
          size="md"
          label={line.name}
          disabled={!line.isEditable}
          onChange={onQty}
        />
        <div className="flex flex-wrap items-center gap-1">
          {line.isEditable && onEditOptions ? (
            <button type="button" className={smallAction} onClick={onEditOptions}>
              <Icon name="pencil" size={16} />
              {t('posUi.cart.editOptions')}
            </button>
          ) : null}
          {line.isEditable && onNote ? (
            <button type="button" className={smallAction} onClick={onNote}>
              <Icon name="note" size={16} />
              {t('posUi.cart.note')}
            </button>
          ) : null}
          {line.isEditable && onDiscount ? (
            <button type="button" className={smallAction} onClick={onDiscount}>
              <Icon name="percent" size={16} />
              {t('posUi.cart.discount')}
            </button>
          ) : null}
          {line.isEditable && onRemove ? (
            <button
              type="button"
              className={cn(smallAction, 'text-danger-text')}
              aria-label={t('posUi.cart.removeLine', { name: line.name })}
              onClick={onRemove}
            >
              <Icon name="trash" size={16} />
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
