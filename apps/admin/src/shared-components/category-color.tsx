import { useTranslation } from 'react-i18next';

import { CATEGORY_COLORS } from '@fnb/contract';

import type { CategoryColor } from '@fnb/contract';
import type { KeyboardEvent } from 'react';

/** Token class of each category colour; written out so Tailwind sees every class (03 section 5). */
const SWATCH_CLASSES: Record<CategoryColor, string> = {
  red: 'bg-category-red',
  orange: 'bg-category-orange',
  amber: 'bg-category-amber',
  blue: 'bg-category-blue',
  green: 'bg-category-green',
  brown: 'bg-category-brown',
};

/** A small round swatch of a category colour with its name; "none" when unset. */
export function CategoryColorDot({ color }: { color: CategoryColor | null }) {
  const { t } = useTranslation('menu');
  return (
    <span className="text-text-muted inline-flex items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className={
          color
            ? `size-3.5 shrink-0 rounded-full ${SWATCH_CLASSES[color]}`
            : 'border-border-strong size-3.5 shrink-0 rounded-full border border-dashed'
        }
      />
      {t(`categories.colors.${color ?? 'none'}`)}
    </span>
  );
}

export interface CategoryColorPickerProps {
  label: string;
  hint?: string;
  value: CategoryColor | null;
  onChange: (value: CategoryColor | null) => void;
  disabled?: boolean;
}

const OPTIONS: readonly (CategoryColor | null)[] = [null, ...CATEGORY_COLORS];

/**
 * Picks a category colour from the brand palette (TD1), as a radio group: arrow keys move the
 * choice, as with any radio group.
 */
export function CategoryColorPicker({
  label,
  hint,
  value,
  onChange,
  disabled = false,
}: CategoryColorPickerProps) {
  const { t } = useTranslation('menu');
  const selectedIndex = Math.max(OPTIONS.indexOf(value), 0);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (step === 0 || disabled) {
      return;
    }
    event.preventDefault();
    const next = OPTIONS[(selectedIndex + step + OPTIONS.length) % OPTIONS.length] ?? null;
    onChange(next);
    const target = event.currentTarget.querySelector<HTMLButtonElement>(
      `[data-color="${next ?? 'none'}"]`,
    );
    target?.focus();
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-text text-sm font-semibold">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-2" onKeyDown={handleKeyDown}>
        {OPTIONS.map((option, index) => {
          const isChecked = index === selectedIndex;
          return (
            <button
              key={option ?? 'none'}
              type="button"
              role="radio"
              data-color={option ?? 'none'}
              aria-checked={isChecked}
              aria-label={t(`categories.colors.${option ?? 'none'}`)}
              tabIndex={isChecked ? 0 : -1}
              disabled={disabled}
              onClick={() => {
                onChange(option);
              }}
              className={[
                'size-8 shrink-0 rounded-full',
                option ? SWATCH_CLASSES[option] : 'border-border-strong bg-bg border border-dashed',
                isChecked ? 'ring-text ring-offset-bg ring-2 ring-offset-2' : '',
                'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-4',
                'disabled:opacity-60',
              ].join(' ')}
            />
          );
        })}
      </div>
      {hint ? <span className="text-text-muted text-xs">{hint}</span> : null}
    </div>
  );
}
