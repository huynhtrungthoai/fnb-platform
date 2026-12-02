import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { IconName } from './icon';
import type { ReactNode } from 'react';

export interface StatCardProps {
  label: string;
  /** The figure, already formatted (`<Money>`, a count…). */
  value: ReactNode;
  /** One short line under the figure. */
  note?: ReactNode;
  icon?: IconName;
  /** Makes the card a toggle button, for example to pick the fund a book shows. */
  onSelect?: () => void;
  /** With `onSelect`: the card is the one chosen (`aria-pressed`). */
  selected?: boolean;
  className?: string;
}

/** A figure with its label, in a row of key numbers above a list (orders, cash book). */
export function StatCard({
  label,
  value,
  note,
  icon,
  onSelect,
  selected = false,
  className,
}: StatCardProps) {
  const body = (
    <>
      <span className="text-text-muted flex items-center gap-2 text-sm font-medium">
        {icon ? <Icon name={icon} size={16} /> : null}
        {label}
      </span>
      <span className="text-text text-xl font-semibold">{value}</span>
      {note ? <span className="text-text-muted text-xs">{note}</span> : null}
    </>
  );
  const base = 'flex min-w-0 flex-col gap-1 rounded-md border p-4 text-start shadow-sm';
  if (onSelect) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          base,
          'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
          selected ? 'border-primary bg-primary-subtle border-2' : 'border-border bg-bg-subtle',
          className,
        )}
      >
        {body}
      </button>
    );
  }
  return <div className={cn(base, 'border-border bg-bg-subtle', className)}>{body}</div>;
}
