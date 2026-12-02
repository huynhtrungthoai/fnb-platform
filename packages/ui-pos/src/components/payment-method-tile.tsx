import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { IconName } from './icon';

export interface PaymentMethodTileProps {
  label: string;
  icon: IconName;
  selected: boolean;
  onSelect: () => void;
  /** Why the method cannot be used now, for example QR while offline; the tile turns off. */
  disabledReason?: string | null;
}

/** A payment method to pick on the payment screen (POS-30, 31). */
export function PaymentMethodTile({
  label,
  icon,
  selected,
  onSelect,
  disabledReason,
}: PaymentMethodTileProps) {
  const isDisabled = Boolean(disabledReason);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={isDisabled}
      onClick={onSelect}
      className={cn(
        'flex min-h-20 flex-col items-start justify-center gap-1 rounded-md border-2 px-4 py-2 text-left',
        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:opacity-50',
        selected ? 'border-primary bg-primary-subtle' : 'border-border bg-bg active:bg-bg-muted',
      )}
    >
      <span className="flex items-center gap-2 text-lg font-semibold">
        <Icon name={icon} size={24} />
        {label}
      </span>
      {disabledReason ? <span className="text-text-muted text-sm">{disabledReason}</span> : null}
    </button>
  );
}
