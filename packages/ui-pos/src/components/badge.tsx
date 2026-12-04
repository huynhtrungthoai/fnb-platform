import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { IconName } from './icon';
import type { ReactNode } from 'react';

/** Meaning of a badge; colour follows meaning, never decoration (docs/ui-rules.md section 2). */
export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';

export interface BadgeProps {
  tone?: BadgeTone;
  /** Status is never shown by colour alone: give an icon or clear text. */
  icon?: IconName;
  children: ReactNode;
}

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-bg-muted text-text-muted',
  info: 'bg-info-subtle text-info-text',
  success: 'bg-success-subtle text-success-text',
  warning: 'bg-warning-subtle text-warning-text',
  danger: 'bg-danger-subtle text-danger-text',
  /** Work in progress (kitchen "preparing", plans/03 section 2.3). */
  accent: 'bg-accent-subtle text-accent-text',
};

/** A short status label, for example the payment state of an order. */
export function Badge({ tone = 'neutral', icon, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </span>
  );
}
