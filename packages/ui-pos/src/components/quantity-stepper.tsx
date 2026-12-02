import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

export interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** `lg` 56 px buttons (default), `md` 44 px in dense cart rows. */
  size?: 'lg' | 'md';
  /** Names what is counted, for example the product name. */
  label?: string;
  disabled?: boolean;
}

/** Minus, the count, plus. A button turns off at its limit. */
export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max = 999,
  size = 'lg',
  label,
  disabled = false,
}: QuantityStepperProps) {
  const { t } = useTranslation('common');
  const buttonClass = cn(
    'rounded-control border-border-strong bg-bg text-text inline-flex items-center justify-center border',
    'active:bg-bg-muted focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
    'disabled:pointer-events-none disabled:opacity-40',
    size === 'lg' ? 'size-touch-pos' : 'size-touch-min',
  );
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-2">
      <button
        type="button"
        className={buttonClass}
        disabled={disabled || value <= min}
        aria-label={t('posUi.quantity.decrease')}
        onClick={() => {
          onChange(Math.max(min, value - 1));
        }}
      >
        <Icon name="minus" size={20} />
      </button>
      <span aria-live="polite" className="min-w-8 text-center text-lg font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        className={buttonClass}
        disabled={disabled || value >= max}
        aria-label={t('posUi.quantity.increase')}
        onClick={() => {
          onChange(Math.min(max, value + 1));
        }}
      >
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}
