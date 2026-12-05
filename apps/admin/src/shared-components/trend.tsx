import { Icon } from '@fnb/ui-web';

import type { ReactNode } from 'react';

export interface TrendProps {
  /** Change against the earlier figure, in percent; null when there is nothing to compare. */
  change: number | null;
  /** The whole sentence, already translated ("+8% so với thứ Năm tuần trước"). */
  children: ReactNode;
  /** A rise is bad for this figure (discounts, voids): it shows in the warning color. */
  isRiseBad?: boolean;
}

/**
 * The note under a key figure: arrow and color by direction, never color alone (the sign and
 * the arrow carry it too).
 */
export function Trend({ change, children, isRiseBad = false }: TrendProps) {
  if (change === null) {
    return <span className="text-text-muted">{children}</span>;
  }
  const isUp = change > 0;
  const isGood = change === 0 || isUp !== isRiseBad;
  return (
    <span
      className={`inline-flex items-center gap-1 ${isGood ? 'text-success-text' : 'text-warning-text'}`}
    >
      <Icon name={isUp ? 'trending-up' : 'trending-down'} size={16} />
      {children}
    </span>
  );
}

/** Change from `previous` to `current` in percent, rounded; null when `previous` is 0. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return null;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}
