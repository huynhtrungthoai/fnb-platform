import { cn } from '../lib/cn';
import { Icon } from './icon';

export interface ChipOption {
  value: string;
  label: string;
}

export interface ChipGroupProps {
  /** Accessible name of the group, for example "Ghi chú nhanh". */
  label: string;
  options: readonly ChipOption[];
  /** Values that are on. */
  selected: readonly string[];
  /** Called with the value tapped; the screen decides what turning it on or off means. */
  onToggle: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Chips that turn on and off independently, with 44 px touch targets; used for preset item notes
 * in the product picker (POS-03). The chosen state shows by surface, a check icon and
 * `aria-pressed`, never by colour alone.
 */
export function ChipGroup({
  label,
  options,
  selected,
  onToggle,
  disabled = false,
  className,
}: ChipGroupProps) {
  if (options.length === 0) {
    return null;
  }
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {options.map((option) => {
        const isOn = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isOn}
            disabled={disabled}
            onClick={() => {
              onToggle(option.value);
            }}
            className={cn(
              'h-touch-min inline-flex items-center gap-1 rounded-full border-2 px-4 text-base',
              'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
              'disabled:opacity-50',
              isOn
                ? 'border-primary bg-primary-subtle text-text font-semibold'
                : 'border-border bg-bg text-text',
            )}
          >
            {isOn ? <Icon name="check" size={16} /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
