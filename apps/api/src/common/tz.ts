/**
 * Timezone maths without a dependency.
 *
 * Every branch carries an IANA zone (default Africa/Cairo). Opening hours are
 * wall-clock times in that zone, so a slot at 10:00 must mean 10:00 for the
 * shop, whatever the season is. Egypt brings daylight saving back on the last
 * Friday of April and drops it on the last Thursday of October, so a fixed +2
 * offset is wrong twice a year: everything here goes through Intl, which knows
 * the real offset for the instant being converted.
 */

const FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = FORMATTERS.get(timeZone);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  FORMATTERS.set(timeZone, created);
  return created;
}

export type LocalParts = { date: string; time: string; year: number; month: number; day: number; hour: number; minute: number };

/** The wall clock of `instant` as seen in `timeZone`. */
export function localParts(instant: Date, timeZone: string): LocalParts {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  // Intl renders midnight as 24 in some locales; normalise it.
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const two = (value: number) => value.toString().padStart(2, '0');
  return {
    date: `${year}-${two(month)}-${two(day)}`,
    time: `${two(hour)}:${two(minute)}`,
    year,
    month,
    day,
    hour,
    minute,
  };
}

/** Offset of `timeZone` at `instant`, in minutes east of UTC (Cairo: 120 or 180). */
export function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = localParts(instant, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, instant.getUTCSeconds());
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
}

/**
 * A wall-clock moment in `timeZone` to the UTC instant it names.
 *
 * Two passes: the first guess uses the offset at the wrong instant, the second
 * uses the offset at the guess, which is what settles the DST edges. A wall
 * clock time that does not exist (the skipped hour) resolves to the instant
 * just after the jump, and an ambiguous one (the repeated hour) resolves to its
 * first occurrence. Both are acceptable for opening hours.
 */
export function zonedToUtc(date: string, minutesOfDay: number, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const hour = Math.floor(minutesOfDay / 60);
  const minute = minutesOfDay % 60;
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let instant = guess - offsetMinutes(new Date(guess), timeZone) * 60000;
  instant = guess - offsetMinutes(new Date(instant), timeZone) * 60000;
  return new Date(instant);
}

/** The UTC range that covers one local calendar day in `timeZone`. */
export function localDayRange(date: string, timeZone: string): { start: Date; end: Date } {
  return { start: zonedToUtc(date, 0, timeZone), end: zonedToUtc(addDays(date, 1), 0, timeZone) };
}

/** Local calendar date of `instant` in `timeZone`, as YYYY-MM-DD. */
export function localDate(instant: Date, timeZone: string): string {
  return localParts(instant, timeZone).date;
}

/** Local wall clock of `instant` in `timeZone`, as HH:mm. */
export function localTime(instant: Date, timeZone: string): string {
  return localParts(instant, timeZone).time;
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

/** 0 = Sunday, matching BranchWorkingHours.weekday. */
export function weekdayOf(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function minutesFromClock(value: string): number {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export function clockFromMinutes(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
}
