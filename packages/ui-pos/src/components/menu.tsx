import { DropdownMenu } from 'radix-ui';

import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { IconName } from './icon';
import type { ReactNode } from 'react';

/** One action of a `Menu`. */
export interface MenuItem {
  key: string;
  label: string;
  icon?: IconName;
  onSelect: () => void;
  tone?: 'default' | 'danger';
  disabled?: boolean;
}

export interface MenuProps {
  /** A focusable element, usually an `IconButton`. */
  trigger: ReactNode;
  header?: ReactNode;
  items: readonly MenuItem[];
  /** Controls placed under the items, for example language and theme switchers. */
  footer?: ReactNode;
  align?: 'start' | 'end';
}

/** The device menu: printers, sync, cash, lock (items 56 px tall). */
export function Menu({ trigger, header, items, footer, align = 'end' }: MenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={4}
          className="z-popover rounded-control border-border bg-bg text-text min-w-72 border p-1 shadow-md"
        >
          {header ? (
            <>
              <div className="px-4 py-2">{header}</div>
              <DropdownMenu.Separator className="bg-border my-1 h-px" />
            </>
          ) : null}
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.key}
              onSelect={item.onSelect}
              {...(item.disabled === undefined ? {} : { disabled: item.disabled })}
              className={cn(
                'h-touch-pos rounded-control flex cursor-default items-center gap-3 px-4 text-base outline-none select-none',
                'data-[highlighted]:bg-bg-muted data-[disabled]:opacity-50',
                item.tone === 'danger' ? 'text-danger-text' : '',
              )}
            >
              {item.icon ? <Icon name={item.icon} size={20} /> : null}
              <span>{item.label}</span>
            </DropdownMenu.Item>
          ))}
          {footer ? (
            <>
              <DropdownMenu.Separator className="bg-border my-1 h-px" />
              <div className="flex flex-col gap-2 px-2 py-2">{footer}</div>
            </>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
