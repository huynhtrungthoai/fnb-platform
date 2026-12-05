/** `+8` or `-2`: a change with its sign always shown. */
export function signed(value: number): string {
  return value > 0 ? `+${String(value)}` : String(value);
}

/** ISO weekday of a `YYYY-MM-DD` date: 1 Monday … 7 Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** ISO weekday numbers as translation keys (`reports:weekdays.1` … `7`). */
export const WEEKDAY_KEYS = ['1', '2', '3', '4', '5', '6', '7'] as const;

/** Translation key of an ISO weekday; Monday for anything out of range. */
export function weekdayKey(weekday: number): (typeof WEEKDAY_KEYS)[number] {
  return WEEKDAY_KEYS[weekday - 1] ?? '1';
}
