import { cn } from '../lib/cn';

import type { ReactNode } from 'react';

export interface ActionBarProps {
  /** Dangerous and secondary actions, on the left, away from the main one. */
  start?: ReactNode;
  /** The single primary action of the screen, on the right. */
  end: ReactNode;
  className?: string;
}

/** Bottom bar of a POS screen: one primary action on the right (docs/ui-rules.md section 3). */
export function ActionBar({ start, end, className }: ActionBarProps) {
  return (
    <div
      className={cn(
        'border-border bg-bg flex items-center justify-between gap-3 border-t px-4 py-3',
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">{start}</div>
      <div className="flex shrink-0 items-center gap-3">{end}</div>
    </div>
  );
}
