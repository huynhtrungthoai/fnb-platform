import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Money } from './money';
import { applyNumPadKey, NumPad } from './num-pad';

/** Largest amount the pad accepts: 999,999,999 VND. */
const MAX_DIGITS = 9;

export interface MoneyInputProps {
  /** Visible label, for example "Khách đưa". */
  label: string;
  /** Whole VND. */
  value: number;
  onChange: (value: number) => void;
  /** Suggested notes or exact amounts, tapped to fill the field (POS-30). */
  quickAmounts?: readonly number[];
  /** Shown under the amount, for example "Thiếu 12.000 ₫". */
  hint?: string;
  error?: boolean;
  /** Hides the pad when the screen already shows one. */
  showPad?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Cash amount typed on the pad, with quick amounts (POS-30, open shift, pay in/out). */
export function MoneyInput({
  label,
  value,
  onChange,
  quickAmounts = [],
  hint,
  error = false,
  showPad = true,
  disabled = false,
  className,
}: MoneyInputProps) {
  const { t } = useTranslation('common');
  const digits = value > 0 ? String(value) : '';
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-col gap-1">
        <span className="text-text-muted text-base font-medium">{label}</span>
        <output
          aria-label={label}
          className={cn(
            'h-control rounded-control bg-bg flex items-center justify-end border-2 px-4 text-3xl font-bold',
            error ? 'border-danger' : 'border-primary',
          )}
        >
          <Money amount={value} />
        </output>
        {hint ? (
          <span className={cn('text-base', error ? 'text-danger-text' : 'text-text-muted')}>
            {hint}
          </span>
        ) : null}
      </div>
      {quickAmounts.length > 0 ? (
        <div role="group" aria-label={t('posUi.money.quick')} className="flex flex-wrap gap-2">
          {quickAmounts.map((amount) => (
            <button
              key={amount}
              type="button"
              disabled={disabled}
              onClick={() => {
                onChange(amount);
              }}
              className={cn(
                'h-touch-pos rounded-control border px-4 text-lg font-semibold',
                'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
                amount === value
                  ? 'border-primary bg-primary-subtle text-primary-text'
                  : 'border-border-strong bg-bg text-text active:bg-bg-muted',
              )}
            >
              <Money amount={amount} />
            </button>
          ))}
        </div>
      ) : null}
      {showPad ? (
        <NumPad
          mode="money"
          disabled={disabled}
          onKey={(key) => {
            onChange(Number(applyNumPadKey(digits, key, MAX_DIGITS) || '0'));
          }}
        />
      ) : null}
    </div>
  );
}
