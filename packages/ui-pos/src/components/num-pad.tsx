import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

/** A key of the pad: a digit, `000` (money), `back` or `clear`. */
export type NumPadKey =
  '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '000' | 'back' | 'clear';

export interface NumPadProps {
  /** `money` has a `000` key; `pin` and `qty` have none. */
  mode: 'money' | 'pin' | 'qty';
  onKey: (key: NumPadKey) => void;
  disabled?: boolean;
  className?: string;
}

const DIGITS: readonly NumPadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Number keys of 56 px or more for PIN, money and quantities (docs/ui-rules.md section 7). */
export function NumPad({ mode, onKey, disabled = false, className }: NumPadProps) {
  const { t } = useTranslation('common');
  const bottom: readonly NumPadKey[] =
    mode === 'money' ? ['000', '0', 'back'] : ['clear', '0', 'back'];
  const keyClass = cn(
    'h-touch-pos rounded-control bg-bg border-border border text-2xl font-semibold tabular-nums',
    'active:bg-bg-muted focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
    'inline-flex items-center justify-center disabled:pointer-events-none disabled:opacity-50',
  );
  const labelOf = (key: NumPadKey): string | undefined =>
    key === 'back' ? t('posUi.numPad.back') : key === 'clear' ? t('posUi.numPad.clear') : undefined;
  return (
    <div className={cn('grid grid-cols-3 gap-2', className)}>
      {[...DIGITS, ...bottom].map((key) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          aria-label={labelOf(key)}
          className={cn(keyClass, key === 'clear' ? 'text-base' : '')}
          onClick={() => {
            onKey(key);
          }}
        >
          {key === 'back' ? (
            <Icon name="backspace" size={24} />
          ) : key === 'clear' ? (
            t('posUi.numPad.clearShort')
          ) : (
            key
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Applies a pad key to a string of digits, keeping at most `maxLength` digits. Numbers drop
 * leading zeros; a PIN keeps them (`keepZeros`).
 */
export function applyNumPadKey(
  value: string,
  key: NumPadKey,
  maxLength: number,
  keepZeros = false,
): string {
  if (key === 'back') {
    return value.slice(0, -1);
  }
  if (key === 'clear') {
    return '';
  }
  const next = value + key;
  return (keepZeros ? next : next.replace(/^0+(?=\d)/, '')).slice(0, maxLength);
}
