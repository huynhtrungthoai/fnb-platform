import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { IconName } from './icon';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label'
> {
  icon: IconName;
  /** Required accessible name, since there is no visible text. */
  label: string;
  variant?: 'ghost' | 'outline';
  /** `lg` 56 px (default), `md` 44 px for dense rows. */
  size?: 'lg' | 'md';
  /** A small count shown on the corner, for example the parked orders. */
  badge?: ReactNode;
}

/** A button that shows only an icon, sized for touch. */
export function IconButton({
  icon,
  label,
  variant = 'ghost',
  size = 'lg',
  badge,
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'rounded-control text-text relative inline-flex shrink-0 items-center justify-center',
        'active:bg-bg-muted focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:pointer-events-none disabled:opacity-50',
        size === 'lg' ? 'size-touch-pos' : 'size-touch-min',
        variant === 'outline' ? 'border-border-strong bg-bg border' : '',
        className,
      )}
    >
      <Icon name={icon} size={24} />
      {badge !== undefined && badge !== null ? (
        <span className="bg-primary text-primary-fg absolute -top-1 -right-1 inline-flex min-w-6 items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums">
          {badge}
        </span>
      ) : null}
    </button>
  );
}
