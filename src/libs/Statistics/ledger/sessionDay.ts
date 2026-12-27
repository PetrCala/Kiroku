import {toDayNumber} from './dayNumber';
import {getLocalParts} from './readLocalParts';
import type {DayNumber, LedgerSession} from './types';

/**
 * The day a session counts on: the one it started on, in its own time zone,
 * whole. `undefined` when it has no usable start.
 *
 * This is the only place that decides it. The hour a person's day starts at
 * (docs/day-boundary.md) isn't followed yet: with `DAY_BOUNDARY` on, this
 * function has to change, and "today" in `useLedger`. That change must not
 * be made by taking six hours off the start: a session entered afterwards
 * carries a placeholder time, usually near midnight, and its date is the one
 * the person picked. Only live sessions may move to the day before.
 *
 * @param timezone The zone to use when the session doesn't carry one
 */
function sessionDay(
  session: LedgerSession,
  timezone: string,
): DayNumber | undefined {
  const startMs = Number(session.start_time);
  // No session is from 1970. A zeroed start would stretch the history, and with
  // it the list of periods, over half a century.
  if (!Number.isFinite(startMs) || startMs <= 0) {
    return undefined;
  }
  // Worked out from the zone, as the calendar does it, and not taken from the
  // time fields saved with the session. Those are saved for its drinks, so one
  // for the start can be left from a drink since moved, in a zone since changed.
  const parts = getLocalParts(startMs, session.timezone ?? timezone);
  const day = parts ? toDayNumber(parts.localDay) : NaN;
  return Number.isInteger(day) ? day : undefined;
}

export default sessionDay;
