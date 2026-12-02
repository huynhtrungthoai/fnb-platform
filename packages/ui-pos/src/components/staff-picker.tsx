import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

/** A person on the lock screen or in the approval dialog. */
export interface StaffSummary {
  id: string;
  name: string;
  /** Role name in the current language. */
  role?: string;
  isLocked?: boolean;
}

export interface StaffPickerProps {
  staff: readonly StaffSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Accessible name of the list. */
  label: string;
  className?: string;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = words.at(-2)?.[0] ?? '';
  const last = words.at(-1)?.[0] ?? '';
  return (first + last).toUpperCase();
}

/** Pick your name before typing the PIN (D-22). Locked accounts are shown but cannot be picked. */
export function StaffPicker({ staff, selectedId, onSelect, label, className }: StaffPickerProps) {
  const { t } = useTranslation('common');
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid grid-cols-2 gap-3', className)}>
      {staff.map((person) => {
        const isSelected = person.id === selectedId;
        const isLocked = person.isLocked ?? false;
        return (
          <button
            key={person.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={isLocked}
            onClick={() => {
              onSelect(person.id);
            }}
            className={cn(
              'bg-bg flex min-h-20 items-center gap-3 rounded-lg border-2 px-4 py-3 text-left',
              'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
              'disabled:opacity-50',
              isSelected ? 'border-primary shadow-sm' : 'border-border active:bg-bg-muted',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'size-control-lg inline-flex shrink-0 items-center justify-center rounded-full text-base font-bold',
                isSelected ? 'bg-primary text-primary-fg' : 'bg-bg-muted text-text-muted',
              )}
            >
              {initials(person.name)}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-text truncate text-lg font-semibold">{person.name}</span>
              {isLocked ? (
                <span className="text-danger-text flex items-center gap-1 text-sm">
                  <Icon name="lock" size={16} />
                  {t('posUi.staff.locked')}
                </span>
              ) : person.role ? (
                <span className="text-text-muted truncate text-sm">{person.role}</span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
