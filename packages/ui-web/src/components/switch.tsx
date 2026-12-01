import { Switch as SwitchPrimitive } from 'radix-ui';
import { useId } from 'react';

import { cn } from '../lib/cn';

import type { ReactNode } from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label; the whole row toggles. With `hideLabel` it only names the switch. */
  label: ReactNode;
  hideLabel?: boolean;
  /** Second line under the label. */
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** An on/off setting that applies at once, such as "Show on POS". */
export function Switch({
  checked,
  onChange,
  label,
  hideLabel = false,
  description,
  disabled = false,
  className,
}: SwitchProps) {
  const id = useId();
  return (
    <div
      className={cn(
        'min-h-touch-min flex items-center gap-3',
        disabled ? 'opacity-60' : '',
        className,
      )}
    >
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className={cn(
          'bg-border-strong relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors',
          'data-[state=checked]:bg-success',
          'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'bg-bg block size-4.5 translate-x-0.75 rounded-full shadow-sm transition-transform',
            'data-[state=checked]:translate-x-4.75',
          )}
        />
      </SwitchPrimitive.Root>
      <label
        htmlFor={id}
        className={cn('flex min-w-0 flex-col gap-0.5', hideLabel ? 'sr-only' : '')}
      >
        <span className="text-text text-sm">{label}</span>
        {description ? <span className="text-text-muted text-xs">{description}</span> : null}
      </label>
    </div>
  );
}
