import { useTranslation } from 'react-i18next';

import { formatDate, formatDateTime, formatTime, resolveLocale } from '@fnb/i18n';

import { cn } from '../lib/cn';

export interface DateTimeProps {
  /** ISO date-time, Date or epoch milliseconds. */
  value: string | Date | number;
  format?: 'time' | 'date' | 'dateTime';
  /** The branch's time zone; defaults to Vietnam. */
  timeZone?: string;
  className?: string;
}

/** A date or time in the current language, in the branch's time zone (docs/ui-rules.md section 6). */
export function DateTime({ value, format = 'dateTime', timeZone, className }: DateTimeProps) {
  const { i18n } = useTranslation();
  const locale = resolveLocale(i18n.language);
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const text =
    format === 'time'
      ? formatTime(date, locale, timeZone)
      : format === 'date'
        ? formatDate(date, locale, timeZone)
        : formatDateTime(date, locale, timeZone);
  return (
    <time dateTime={date.toISOString()} className={cn('tabular-nums', className)}>
      {text}
    </time>
  );
}
