import { Icon } from '@fnb/ui-web';

import type { IconName } from '@fnb/ui-web';
import type { ReactNode } from 'react';

export interface NoticeProps {
  /** Meaning of the message; colours come from the matching status tokens. */
  tone?: 'info' | 'warning' | 'danger';
  icon?: IconName;
  /** A link or button after the message, for example "Xem tồn kho". */
  action?: ReactNode;
  children: ReactNode;
}

const TONES = {
  info: 'bg-info-subtle text-info-text',
  warning: 'bg-warning-subtle text-warning-text',
  danger: 'bg-danger-subtle text-danger-text',
} as const;

const ICONS: Record<NonNullable<NoticeProps['tone']>, IconName> = {
  info: 'info',
  warning: 'triangle-alert',
  danger: 'circle-alert',
};

/** A one-line message above a table or form: low stock, pending deductions, a hint. */
export function Notice({ tone = 'info', icon, action, children }: NoticeProps) {
  return (
    <div
      role={tone === 'info' ? 'note' : 'status'}
      className={`rounded-control flex flex-wrap items-center gap-2 p-3 text-sm ${TONES[tone]}`}
    >
      <Icon name={icon ?? ICONS[tone]} size={16} />
      <span className="min-w-0 grow">{children}</span>
      {action}
    </div>
  );
}
