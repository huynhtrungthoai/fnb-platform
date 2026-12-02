import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';
import { applyNumPadKey, NumPad } from './num-pad';

export interface PinInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Called once all digits are typed. */
  onComplete?: (pin: string) => void;
  length?: number;
  /** Message of a wrong PIN, a lock, or another problem; shown with an icon. */
  error?: string;
  disabled?: boolean;
  /** Accessible name of the dots, for example "PIN of Nguyễn Lan". */
  label?: string;
}

/** A 6-digit PIN typed on the pad; digits are never shown (POS sign-in, ApprovalDialog). */
export function PinInput({
  value,
  onChange,
  onComplete,
  length = 6,
  error,
  disabled = false,
  label,
}: PinInputProps) {
  const { t } = useTranslation('common');
  return (
    <div className="flex flex-col items-center gap-4">
      <div role="status" aria-label={label ?? t('posUi.pin.label')} className="flex gap-3">
        {Array.from({ length }, (_, index) => (
          <span
            key={index}
            className={cn(
              'size-4 rounded-full border-2',
              index < value.length ? 'bg-text border-text' : 'border-border-strong',
              error ? 'border-danger' : '',
            )}
          />
        ))}
      </div>
      <p className="text-text-muted sr-only">
        {t('posUi.pin.typed', { digits: value.length, length })}
      </p>
      {error ? (
        <p role="alert" className="text-danger-text flex items-center gap-2 text-base">
          <Icon name="circle-alert" size={20} />
          <span>{error}</span>
        </p>
      ) : null}
      <NumPad
        mode="pin"
        disabled={disabled}
        className="max-w-dialog-sm w-full"
        onKey={(key) => {
          const next = applyNumPadKey(value, key, length, true);
          onChange(next);
          if (next.length === length && value.length < length) {
            onComplete?.(next);
          }
        }}
      />
    </div>
  );
}
