import { cn } from '../lib/cn';
import { Icon } from './icon';
import { Spinner } from './spinner';

import type { IconName } from './icon';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface DangerButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> {
  /** `solid` only inside a `ConfirmDialog`; screens use `outline`, placed away from the main action. */
  variant?: 'outline' | 'solid';
  /** Required: the action is named by an icon as well as by colour. */
  icon: IconName;
  size?: 'lg' | 'md';
  loading?: boolean;
  children: ReactNode;
}

/** An action that is hard to undo (void an order, close a shift with a difference). Confirm first. */
export function DangerButton({
  variant = 'outline',
  icon,
  size = 'lg',
  loading = false,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: DangerButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={(disabled ?? false) || loading}
      aria-busy={loading || undefined}
      className={cn(
        'rounded-control inline-flex items-center justify-center gap-2 px-4 font-semibold whitespace-nowrap select-none',
        'duration-fast transition-colors',
        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:pointer-events-none disabled:opacity-50',
        size === 'lg' ? 'h-control text-control' : 'h-control-lg text-base',
        variant === 'solid'
          ? 'bg-danger text-danger-fg active:opacity-90'
          : 'border-danger bg-bg text-danger-text active:bg-danger active:text-danger-fg border',
        className,
      )}
    >
      {loading ? <Spinner size="sm" /> : <Icon name={icon} size={20} />}
      <span>{children}</span>
    </button>
  );
}
