import { cn } from '../lib/cn';
import { Input } from './input';

/** A business-day period, both days included (`YYYY-MM-DD`). */
export interface DateRange {
  from: string;
  to: string;
}

/** A shortcut such as "Today" or "This month"; the app computes it by business day. */
export interface DateRangePreset {
  key: string;
  label: string;
  range: DateRange;
}

export interface DateRangePickerProps {
  /** Accessible name of the group. */
  label: string;
  value: DateRange;
  onChange: (range: DateRange) => void;
  fromLabel: string;
  toLabel: string;
  presets?: readonly DateRangePreset[];
  className?: string;
}

/**
 * Picks a period of business days (RPT-50): two date fields and optional shortcuts. A day after
 * `to` moves `to` along, so the period never runs backwards.
 */
export function DateRangePicker({
  label,
  value,
  onChange,
  fromLabel,
  toLabel,
  presets = [],
  className,
}: DateRangePickerProps) {
  const active = presets.find(
    (preset) => preset.range.from === value.from && preset.range.to === value.to,
  );
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex flex-wrap items-end gap-3', className)}
    >
      {presets.length > 0 ? (
        <div className="bg-bg-muted inline-flex flex-wrap gap-1 rounded-md p-1">
          {presets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              aria-pressed={active?.key === preset.key}
              onClick={() => {
                onChange(preset.range);
              }}
              className={cn(
                'h-control-sm text-text-muted rounded-sm px-3 text-sm',
                'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
                'aria-pressed:bg-bg aria-pressed:text-text aria-pressed:font-semibold aria-pressed:shadow-sm',
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
      ) : null}
      <Input
        type="date"
        label={fromLabel}
        value={value.from}
        max={value.to}
        onChange={(from) => {
          if (from !== '') {
            onChange({ from, to: from > value.to ? from : value.to });
          }
        }}
      />
      <Input
        type="date"
        label={toLabel}
        value={value.to}
        min={value.from}
        onChange={(to) => {
          if (to !== '') {
            onChange({ from: to < value.from ? to : value.from, to });
          }
        }}
      />
    </div>
  );
}
