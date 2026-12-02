import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';
import { Money } from './money';
import { QuantityStepper } from './quantity-stepper';

/** An option of a group as the dialog shows it. */
export interface ModifierOptionView {
  id: string;
  name: string;
  /** Price added per unit; 0 shows nothing. */
  priceDelta: number;
  /** Times chosen; 0 when not chosen. */
  quantity: number;
  isSoldOut?: boolean;
}

/** A group of the dialog: variants first, then the product's modifier groups (12). */
export interface ModifierGroupView {
  id: string;
  name: string;
  min: number;
  max: number;
  /** Times one option may be repeated (MENU-22); 1 hides the stepper. */
  maxRepeat: number;
  /** Options still needed to reach the minimum. */
  missing: number;
  /** The maximum is reached: the other options are off. */
  isFull: boolean;
  options: readonly ModifierOptionView[];
}

export interface ModifierGroupPickerProps {
  groups: readonly ModifierGroupView[];
  onToggle: (groupId: string, optionId: string) => void;
  onQuantity?: (groupId: string, optionId: string, quantity: number) => void;
}

/** Variant and modifier choices with min/max rules (POS-02). Rules live in `pos-core`. */
export function ModifierGroupPicker({ groups, onToggle, onQuantity }: ModifierGroupPickerProps) {
  const { t } = useTranslation('common');
  const ruleText = (group: ModifierGroupView): string => {
    if (group.min >= 1 && group.max === 1) {
      return t('posUi.modifiers.pickOneRequired');
    }
    if (group.max === 1) {
      return t('posUi.modifiers.pickOneOptional');
    }
    return group.min >= 1
      ? t('posUi.modifiers.pickRange', { min: String(group.min), max: String(group.max) })
      : t('posUi.modifiers.pickUpTo', { max: String(group.max) });
  };
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => {
        const isSingle = group.max === 1;
        return (
          <fieldset key={group.id} className="flex flex-col gap-2">
            <legend className="flex w-full flex-wrap items-baseline gap-2">
              <span className="text-lg font-semibold">{group.name}</span>
              <span className="text-text-muted text-sm">{ruleText(group)}</span>
              {group.missing > 0 ? (
                <span className="text-danger-text flex items-center gap-1 text-sm font-semibold">
                  <Icon name="circle-alert" size={16} />
                  {t('posUi.modifiers.missing')}
                </span>
              ) : null}
            </legend>
            <div
              role={isSingle ? 'radiogroup' : 'group'}
              aria-label={group.name}
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            >
              {group.options.map((option) => {
                const isChosen = option.quantity > 0;
                const isSoldOut = option.isSoldOut ?? false;
                const isDisabled = isSoldOut || (!isChosen && group.isFull && !isSingle);
                return (
                  <div
                    key={option.id}
                    className={cn(
                      'flex flex-col rounded-md border-2',
                      isChosen ? 'border-primary bg-primary-subtle' : 'border-border bg-bg',
                      isDisabled ? 'opacity-50' : '',
                    )}
                  >
                    <button
                      type="button"
                      role={isSingle ? 'radio' : 'checkbox'}
                      aria-checked={isChosen}
                      disabled={isDisabled}
                      onClick={() => {
                        onToggle(group.id, option.id);
                      }}
                      className={cn(
                        'h-touch-pos flex items-center justify-between gap-2 rounded-md px-3 text-left',
                        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
                      )}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className={cn('truncate text-base', isChosen ? 'font-semibold' : '')}>
                          {option.name}
                        </span>
                        {isSoldOut ? (
                          <span className="text-text-muted text-xs font-semibold">
                            {t('posUi.product.soldOut')}
                          </span>
                        ) : null}
                      </span>
                      {option.priceDelta > 0 ? (
                        <span className="text-text-muted text-sm">
                          +<Money amount={option.priceDelta} />
                        </span>
                      ) : null}
                    </button>
                    {isChosen && group.maxRepeat > 1 && onQuantity ? (
                      <div className="flex justify-center pb-2">
                        <QuantityStepper
                          size="md"
                          value={option.quantity}
                          min={0}
                          max={group.maxRepeat}
                          label={option.name}
                          onChange={(quantity) => {
                            onQuantity(group.id, option.id, quantity);
                          }}
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
