import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { PermissionCode } from '@fnb/contract';
import type { ReactNode } from 'react';

export interface NoPermissionProps {
  /** The permission the area needs; its name is shown so the user knows what to ask for. */
  permission?: PermissionCode;
  title?: string;
  action?: ReactNode;
  className?: string;
}

/** Shown in place of a screen or area the staff member may not use. */
export function NoPermission({ permission, title, action, className }: NoPermissionProps) {
  const { t } = useTranslation(['common', 'permissions']);
  const permissionName = permission
    ? t(`permissions:codes.${permission}.name`, { defaultValue: permission })
    : null;
  return (
    <div
      role="status"
      className={cn('flex flex-col items-center gap-3 p-8 text-center', className)}
    >
      <span className="size-control-xl bg-bg-muted text-text-muted inline-flex items-center justify-center rounded-full">
        <Icon name="lock" size={24} />
      </span>
      <p className="text-text text-lg font-semibold">{title ?? t('states.noPermissionTitle')}</p>
      <p className="text-text-muted text-base">
        {permissionName
          ? t('states.noPermissionNeeds', { permission: permissionName })
          : t('states.noPermissionDescription')}
      </p>
      {action ?? null}
    </div>
  );
}
