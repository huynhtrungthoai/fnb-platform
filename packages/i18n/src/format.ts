import { assertVndAmount, DEFAULT_TIME_ZONE } from '@fnb/utils';

import { localize } from './localize.js';

import type { LocalizedText, Locale } from '@fnb/contract';

/**
 * Display formatting (plans/40-i18n-copy.md section 8). Apps never build these strings by hand:
 * no appended "đ", no `toLocaleString`. Dates are shown in the branch's time zone.
 */

const NUMBER_LOCALES: Record<Locale, string> = { vi: 'vi-VN', en: 'en-US' };
// British English gives the day-first "26 Nov 2026" the copy guide asks for.
const DATE_LOCALES: Record<Locale, string> = { vi: 'vi-VN', en: 'en-GB' };

type DateInput = Date | string | number;

function toDate(value: DateInput): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date: ${String(value)}`);
  }
  return date;
}

/** Formats an integer VND amount: `120.000 ₫` in Vietnamese, `₫120,000` in English. */
export function formatMoney(amount: number, locale: Locale): string {
  assertVndAmount(amount);
  return new Intl.NumberFormat(NUMBER_LOCALES[locale], {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Formats a plain number: `1.234,5` in Vietnamese, `1,234.5` in English. */
export function formatNumber(
  value: number,
  locale: Locale,
  options: Pick<Intl.NumberFormatOptions, 'minimumFractionDigits' | 'maximumFractionDigits'> = {},
): string {
  return new Intl.NumberFormat(NUMBER_LOCALES[locale], options).format(value);
}

/** Formats a calendar date: `26/11/2026` in Vietnamese, `26 Nov 2026` in English. */
export function formatDate(
  value: DateInput,
  locale: Locale,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const options: Intl.DateTimeFormatOptions =
    locale === 'vi'
      ? { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }
      : { day: '2-digit', month: 'short', year: 'numeric', timeZone };
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], options).format(toDate(value));
}

/** Day, month and year fields of a `YYYY-MM-DD` date, read as a calendar day. */
function calendarParts(value: string, locale: Locale, options: Intl.DateTimeFormatOptions) {
  const parts = new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    ...options,
    timeZone: 'UTC',
  }).formatToParts(toDate(`${value.slice(0, 10)}T00:00:00Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return { day: part('day'), month: part('month'), year: part('year') };
}

/**
 * Formats a business day without the year, for chart labels: `26/11` in Vietnamese, `26 Nov` in
 * English. `YYYY-MM-DD` strings are read as calendar days, not instants.
 */
export function formatShortDate(value: string, locale: Locale): string {
  if (locale === 'vi') {
    const { day, month } = calendarParts(value, locale, { day: '2-digit', month: '2-digit' });
    return `${day}/${month}`;
  }
  const { day, month } = calendarParts(value, locale, { day: 'numeric', month: 'short' });
  return `${day} ${month}`;
}

/** Formats a month of a `YYYY-MM-DD` date: `11/2026` in Vietnamese, `Nov 2026` in English. */
export function formatMonth(value: string, locale: Locale): string {
  if (locale === 'vi') {
    const { month, year } = calendarParts(value, locale, { month: '2-digit', year: 'numeric' });
    return `${month}/${year}`;
  }
  const { month, year } = calendarParts(value, locale, { month: 'short', year: 'numeric' });
  return `${month} ${year}`;
}

/** Formats a time of day on the 24-hour clock in both languages: `14:30`. */
export function formatTime(
  value: DateInput,
  locale: Locale,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(toDate(value));
}

/** Formats time then date, for example `14:30 26/11/2026`. */
export function formatDateTime(
  value: DateInput,
  locale: Locale,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  return `${formatTime(value, locale, timeZone)} ${formatDate(value, locale, timeZone)}`;
}

/** Unit of a quantity: a catalog name in both languages, or plain text. */
type UnitText = LocalizedText | string;

function unitLabel(unit: UnitText, locale: Locale): string {
  return typeof unit === 'string' ? unit : localize(unit, locale);
}

/**
 * Formats a stock quantity with its unit (16: three decimals at most): `1.240 cái`, `2,5 kg`.
 * `signed` puts `+` before positive values, for movements.
 */
export function formatQuantity(
  value: number,
  unit: UnitText,
  locale: Locale,
  options: { signed?: boolean } = {},
): string {
  const number = new Intl.NumberFormat(NUMBER_LOCALES[locale], {
    maximumFractionDigits: 3,
    signDisplay: options.signed ? 'exceptZero' : 'auto',
  }).format(value);
  const label = unitLabel(unit, locale);
  return label.length > 0 ? `${number} ${label}` : number;
}

/**
 * Formats an average cost per base unit, which keeps decimals (16: `numeric(18,4)`), shown with
 * at most two: `2.797,5 ₫ / cái`.
 */
export function formatUnitCost(value: number, unit: UnitText, locale: Locale): string {
  const money = new Intl.NumberFormat(NUMBER_LOCALES[locale], {
    style: 'currency',
    currency: 'VND',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
  const label = unitLabel(unit, locale);
  return label.length > 0 ? `${money} / ${label}` : money;
}

/** Formats a percentage given in percent (`12.5` → `12,5%`), one decimal at most. */
export function formatPercent(value: number, locale: Locale): string {
  return new Intl.NumberFormat(NUMBER_LOCALES[locale], {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value / 100);
}
