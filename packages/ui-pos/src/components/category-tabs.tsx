import { cn } from '../lib/cn';

export interface CategoryTab {
  id: string;
  label: string;
}

export interface CategoryTabsProps {
  /** Accessible name of the row. */
  label: string;
  items: readonly CategoryTab[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

/** Product categories as round tabs; the chosen one is filled (POS-01). Scrolls sideways. */
export function CategoryTabs({ label, items, value, onChange, className }: CategoryTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('flex gap-2 overflow-x-auto pb-1', className)}
    >
      {items.map((item) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => {
              onChange(item.id);
            }}
            className={cn(
              'h-touch-min shrink-0 rounded-full border px-5 text-base font-semibold whitespace-nowrap',
              'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
              isActive
                ? 'border-primary bg-primary text-primary-fg'
                : 'border-border-strong bg-bg text-text active:bg-bg-muted',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
