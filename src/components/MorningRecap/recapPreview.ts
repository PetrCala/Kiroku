import type {RecapNow} from '@libs/MorningRecap';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getSessionEntries} from '@libs/SessionEntries';
import {setTimeOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

const {MAX_LAST_DRINK_AGE, MAX_SPAN, MIN_LAST_DRINK_AGE} = CONST.MORNING_RECAP;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What a preview's clock says when the night is long past. */
const PREVIEW_TIME = {hours: 9, minutes: 12};

/** Builds nobody gets from a store. Only they have "Recap (test)". */
const PREVIEW_ENVIRONMENTS: string[] = [
  CONST.ENVIRONMENT.DEV,
  CONST.ENVIRONMENT.ADHOC,
  CONST.ENVIRONMENT.STAGING,
];

function isPreviewBuild(environment: string): boolean {
  return PREVIEW_ENVIRONMENTS.includes(environment);
}

/** Whether "Recap (test)" can show a session: the limits of a real recap. */
function canPreviewRecap(session: DrinkingSession | undefined): boolean {
  const entries = getSessionEntries(session);
  const first = entries.at(0);
  const last = entries.at(-1);
  return !!first && !!last && last.ts - first.ts <= MAX_SPAN;
}

/**
 * What time a preview pretends it is: the real one the morning after, and for
 * an older session 09:12 on the first morning at least four hours past its
 * last drink.
 */
function getPreviewNow(session: DrinkingSession, now: RecapNow): RecapNow {
  const last = getSessionEntries(session).at(-1);
  if (!last) {
    return now;
  }
  const age = now.time - last.ts;
  if (age >= MIN_LAST_DRINK_AGE && age <= MAX_LAST_DRINK_AGE) {
    return now;
  }
  const timezone = getSessionTimezone(session);
  const {hours, minutes} = PREVIEW_TIME;
  const earliest = last.ts + MIN_LAST_DRINK_AGE;
  const sameDay = setTimeOfDay(earliest, timezone, hours, minutes);
  return {
    time:
      sameDay >= earliest
        ? sameDay
        : setTimeOfDay(earliest + DAY_MS, timezone, hours, minutes),
    deviceTimezone: timezone,
  };
}

export {canPreviewRecap, getPreviewNow, isPreviewBuild};
