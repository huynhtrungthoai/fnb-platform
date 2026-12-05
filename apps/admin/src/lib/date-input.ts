import { DEFAULT_TIME_ZONE, getBusinessDate, toZonedDateTime, zonedTimeToUtc } from '@fnb/utils';

const pad = (value: number) => String(value).padStart(2, '0');

/** An instant as the value of a `datetime-local` input, on the shop's wall clock. */
export function toDateTimeInput(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const zoned = toZonedDateTime(value instanceof Date ? value : new Date(value), timeZone);
  return `${String(zoned.year)}-${pad(zoned.month)}-${pad(zoned.day)}T${pad(zoned.hour)}:${pad(zoned.minute)}`;
}

/** The instant of a `datetime-local` value read on the shop's wall clock; null when invalid. */
export function fromDateTimeInput(value: string, timeZone = DEFAULT_TIME_ZONE): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute] = match.map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return null;
  }
  return zonedTimeToUtc(
    { year, month, day, hour: hour ?? 0, minute: minute ?? 0 },
    timeZone,
  ).toISOString();
}

/** Business day `days` days before today (default time zone and cut-off, D-36). */
export function businessDateDaysAgo(days: number, now: Date = new Date()): string {
  return getBusinessDate(new Date(now.getTime() - days * 24 * 60 * 60 * 1000));
}
