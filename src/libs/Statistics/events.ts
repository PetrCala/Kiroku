import CONST from '@src/CONST';
import {entrySdu, entryUnits, getSessionEntries} from '@libs/SessionEntries';
import type {DrinkDefaults} from '@libs/SessionEntries';
import {getDayOfSession} from '@libs/SessionDay';
import type DrinkingSession from '@src/types/onyx/DrinkingSession';
import type {UserDrinkingSessionsList} from '@src/types/onyx/DrinkingSession';
import type {DayStartHour, DrinksToUnits} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {isoWeekLabel, resolveLocalParts} from './localParts';
import type {DrinkEvent, WeekStart} from './types';

/** Calendar identity shared by every drink in a session (the session's day). */
type AnchorParts = {
  localDay: string;
  localMonth: string;
  localIsoWeek: string;
  localDow: number;
  isWeekend: boolean;
};

/**
 * Derive a session's calendar identity once from the day it belongs to
 * (`getDayOfSession`). Every drink in the session inherits these
 * day/week/month/dow fields, so a session that crosses midnight (or a month/year
 * boundary) counts on one day, the calendar's. The per-drink `localHour` is kept
 * on the real drink time by the caller.
 *
 * Returns `null` only when the session has no day at all.
 *
 * NOTE: the week, the month and the weekday come from the day and never from
 * `start_time`. A start shifted by the day start hour would be wrong on the
 * nights the clocks change, and for sessions the hour doesn't count for.
 */
function anchorPartsForSession(
  session: DrinkingSession,
  sessionTz: string,
  weekStart: WeekStart,
  dayStartHour: DayStartHour,
): AnchorParts | null {
  const localDay = getDayOfSession(session, sessionTz, dayStartHour);
  if (!localDay) {
    return null;
  }
  const midnightUtc = Date.parse(localDay);
  const calendarDow = new Date(midnightUtc).getUTCDay();
  return {
    localDay,
    localMonth: localDay.slice(0, 7),
    localIsoWeek: isoWeekLabel(midnightUtc),
    localDow: (calendarDow - weekStart + 7) % 7,
    isWeekend: calendarDow === 0 || calendarDow === 6,
  };
}

/**
 * Single-slot last-call cache. Onyx values come in with stable identity
 * until structurally changed, so identity equality on the object inputs is
 * the "hash" the spec refers to. The hook layer in v2-D additionally wraps
 * this in `useMemo`; the module-level cache is cheap insurance for
 * consecutive identical calls (tests, debug screens, multiple components
 * in a single render).
 */
let lastCall: {
  sessions: unknown;
  drinksToUnits: unknown;
  drinkDefaults: unknown;
  timezone: string;
  weekStart: WeekStart;
  dayStartHour: DayStartHour;
  result: DrinkEvent[];
} | null = null;

/**
 * Materialise the per-drink event stream from raw Onyx sessions. One pass:
 * iterate users → sessions → entries (read through the `SessionEntries`
 * adapter, so legacy buckets and v2 entries look the same) → emit one
 * `DrinkEvent` per entry.
 *
 * - Excludes only sessions with non-finite `start_time`. In-progress
 *   (`ongoing`) sessions ARE included so a live session counts toward the
 *   monthly stats just as it does on the calendar (the owner's even-fresher
 *   live buffer is overlaid separately in `useHomeStats`).
 * - `localDow` is rotated so 0 = `weekStart`; `isWeekend` is the absolute
 *   calendar Sat/Sun.
 * - Legacy buckets (numeric or `{count, volume_ml?, abv?}`) and v2 entries
 *   produce the same events; units and SDU come from `entryUnits` and
 *   `entrySdu`, the one unit computation shared with the session screens.
 * - `sdu` is omitted when neither per-entry overrides nor `drinkDefaults`
 *   can supply both `ml` and `abv`.
 * - Pure. Memoised on input identity (sessions / drinksToUnits /
 *   drinkDefaults) plus equality of `timezone`, `weekStart` and `dayStartHour`.
 *
 * @param dayStartHour The hour the day of the sessions' owner starts at. Events
 *   of several users are all put on their days by this one hour.
 */
function buildDrinkEvents(
  sessions: UserDrinkingSessionsList | undefined,
  drinksToUnits: DrinksToUnits | undefined,
  drinkDefaults: DrinkDefaults | undefined,
  timezone: SelectedTimezone,
  weekStart: WeekStart,
  dayStartHour: DayStartHour,
): DrinkEvent[] {
  if (
    lastCall &&
    lastCall.sessions === sessions &&
    lastCall.drinksToUnits === drinksToUnits &&
    lastCall.drinkDefaults === drinkDefaults &&
    lastCall.timezone === timezone &&
    lastCall.weekStart === weekStart &&
    lastCall.dayStartHour === dayStartHour
  ) {
    return lastCall.result;
  }

  const events: DrinkEvent[] = [];
  if (!sessions) {
    lastCall = {
      sessions,
      drinksToUnits,
      drinkDefaults,
      timezone,
      weekStart,
      dayStartHour,
      result: events,
    };
    return events;
  }

  for (const userId of Object.keys(sessions)) {
    const userSessions = sessions[userId];
    if (!userSessions) {
      continue;
    }
    for (const sessionId of Object.keys(userSessions)) {
      const session: DrinkingSession | undefined = userSessions[sessionId];
      if (!session) {
        continue;
      }
      const startMs = Number(session.start_time);
      if (!Number.isFinite(startMs)) {
        continue;
      }
      const sessionTz = session.timezone ?? timezone;
      const sessionDurationMin =
        typeof session.end_time === 'number' &&
        Number.isFinite(session.end_time)
          ? (session.end_time - startMs) / 60000
          : undefined;
      const blackoutSession = session.blackout === true;
      // An in-progress session is live by definition (it counts as live even if
      // its `type` were somehow unset); otherwise trust the stored `type`.
      const sessionType = session.ongoing
        ? CONST.SESSION.TYPES.LIVE
        : session.type;
      const entries = getSessionEntries(session, userId);
      if (entries.length === 0) {
        continue;
      }
      // The whole session is anchored to its day; every drink below inherits
      // these calendar fields (only `localHour` stays per-drink).
      const anchor = anchorPartsForSession(
        session,
        sessionTz,
        weekStart,
        dayStartHour,
      );
      if (!anchor) {
        continue;
      }
      for (const entry of entries) {
        const ts = entry.ts;
        const parts = resolveLocalParts(ts, sessionTz);
        if (!parts) {
          continue;
        }
        // Only the hour is taken from the drink's own time; day/week/month/dow
        // come from the session anchor.
        const {localHour} = parts;
        events.push({
          userId,
          sessionId,
          ts,
          localDay: anchor.localDay,
          localIsoWeek: anchor.localIsoWeek,
          localMonth: anchor.localMonth,
          localHour,
          localDow: anchor.localDow,
          isWeekend: anchor.isWeekend,
          drinkKey: entry.key,
          count: entry.count,
          units: entryUnits(entry, drinksToUnits),
          sdu: entrySdu(entry, drinkDefaults),
          blackoutSession,
          sessionDurationMin,
          sessionType,
        });
      }
    }
  }

  lastCall = {
    sessions,
    drinksToUnits,
    drinkDefaults,
    timezone,
    weekStart,
    dayStartHour,
    result: events,
  };
  return events;
}

export default buildDrinkEvents;
export type {DrinkDefaults};
