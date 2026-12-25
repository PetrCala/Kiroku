/**
 * All the calendar fields of an instant in a timezone in one go, for loops over
 * many drinks: the offset is looked up once and the rest is arithmetic.
 */
import {getUtcOffset} from '@libs/ZonedTime';

/**
 * ISO 8601 week label (`RRRR-'W'II`) for a UTC-midnight stamp of a local wall
 * day. The week-numbering year and week can both differ from the calendar year
 * at the Dec/Jan boundary: 2021-01-01 belongs to 2020-W53.
 */
function isoWeekLabel(localMidnightUtc: number): string {
  const thursday = new Date(localMidnightUtc);
  const dayFromMonday = (thursday.getUTCDay() + 6) % 7;
  thursday.setUTCDate(thursday.getUTCDate() - dayFromMonday + 3);
  const isoYear = thursday.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const firstOffset = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstOffset + 3);
  const week =
    1 +
    Math.round((thursday.getTime() - firstThursday.getTime()) / 604_800_000);
  return `${String(isoYear).padStart(4, '0')}-W${String(week).padStart(2, '0')}`;
}

type LocalParts = {
  /** `yyyy-MM-dd` in the target timezone. */
  localDay: string;
  /** `yyyy-MM` in the target timezone. */
  localMonth: string;
  /** 0..23 in the target timezone. */
  localHour: number;
  /** ISO-8601 week label `RRRR-Www` in the target timezone. */
  localIsoWeek: string;
  /** Calendar day of week, 0=Sunday..6=Saturday (weekStart-independent). */
  calendarDow: number;
};

/**
 * The calendar fields of `ts` in `timeZone`, or null when `ts` isn't an instant.
 * A timezone the engine doesn't know counts as UTC.
 */
function resolveLocalParts(ts: number, timeZone: string): LocalParts | null {
  const offset = getUtcOffset(ts, timeZone);
  if (Number.isNaN(offset)) {
    return null;
  }
  const wall = new Date(ts + offset);
  const year = wall.getUTCFullYear();
  const month = wall.getUTCMonth() + 1;
  const day = wall.getUTCDate();
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const localMidnightUtc = Date.UTC(year, month - 1, day);
  return {
    localDay: `${yyyy}-${mm}-${dd}`,
    localMonth: `${yyyy}-${mm}`,
    localHour: wall.getUTCHours(),
    localIsoWeek: isoWeekLabel(localMidnightUtc),
    calendarDow: new Date(localMidnightUtc).getUTCDay(),
  };
}

export {resolveLocalParts, isoWeekLabel};
export type {LocalParts};
