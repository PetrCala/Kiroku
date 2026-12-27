import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getSessionEntries, isSchemaV2Session} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {isSharedSession} from '@libs/SharedSessionUtils';
import {getTimeOfDay, setTimeOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionId,
  RecapDoneList,
  RecapDraft,
} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {getRecapNight, isRecapNightRunning} from './night';
import {getRecapGroups, planRecap} from './plan';
import type {RecapNight, RecapNow, RecapSessions} from './types';

const {
  MAX_LAST_DRINK_AGE,
  MAX_SPAN,
  MIN_LAST_DRINK_AGE,
  MORNING_HOUR,
  TYPED_IN_FROM_HOUR,
  TYPED_IN_TO_HOUR,
} = CONST.MORNING_RECAP;

const DAY = 24 * 60 * 60 * 1000;

/** The first 06:00 after `ts` on the clock in `timezone`. */
function getNextMorning(ts: Timestamp, timezone: SelectedTimezone): Timestamp {
  const sameDay = setTimeOfDay(ts, timezone, MORNING_HOUR, 0);
  if (sameDay > ts) {
    return sameDay;
  }
  // A day after 06:00 is between 05:00 and 07:00 of the next day, whatever the
  // clocks did meanwhile.
  return setTimeOfDay(sameDay + DAY, timezone, MORNING_HOUR, 0);
}

/**
 * The session with the newest start that isn't in the future. A session whose
 * record lacks a start can't be placed and is passed over.
 */
function getLatestSessionId(
  {stored, live}: RecapSessions,
  now: Timestamp,
): DrinkingSessionId | undefined {
  const starts = Object.entries(stored ?? {}).map(
    ([id, session]) => [id, session?.start_time] as const,
  );
  if (live?.id && !stored?.[live.id]) {
    starts.push([live.id, live.start_time]);
  }
  let latest: {id: DrinkingSessionId; start: Timestamp} | undefined;
  starts.forEach(([id, start]) => {
    if (
      Number.isFinite(start) &&
      start <= now &&
      (!latest || start > latest.start)
    ) {
      latest = {id, start};
    }
  });
  return latest?.id;
}

/** The user's own live session in the format the recap can write to. */
function isRecapKind(session: DrinkingSession): boolean {
  return (
    session.type === CONST.SESSION.TYPES.LIVE &&
    isSchemaV2Session(session) &&
    !isSharedSession(session)
  );
}

/**
 * Whether the whole night was typed in the next morning: one group of drinks,
 * all of it between 06:00 and noon where the session took place.
 */
function isTypedInAfterwards(
  entries: SessionEntryWithId[],
  timezone: SelectedTimezone,
): boolean {
  const groups = getRecapGroups(entries);
  if (groups.length !== 1) {
    return false;
  }
  return [groups[0].from, groups[0].to].every(ts => {
    const {hours} = getTimeOfDay(ts, timezone);
    return hours >= TYPED_IN_FROM_HOUR && hours < TYPED_IN_TO_HOUR;
  });
}

/** Whether the night is over and is still last night. */
function isLastNight(night: RecapNight, now: RecapNow): boolean {
  const entries = getSessionEntries(night);
  const first = entries.at(0);
  const last = entries.at(-1);
  if (!first || !last) {
    return false;
  }
  const age = now.time - last.ts;
  return (
    now.time >= getNextMorning(night.start_time, now.deviceTimezone) &&
    age >= MIN_LAST_DRINK_AGE &&
    age <= MAX_LAST_DRINK_AGE &&
    last.ts - first.ts <= MAX_SPAN &&
    !isTypedInAfterwards(entries, getSessionTimezone(night))
  );
}

/**
 * The night the recap is for, or `undefined` (docs/morning-recap.md, 2).
 *
 * A recap the user was in the middle of comes first: as long as its session is
 * running, it goes on where it was, whatever the rule says about the last drink
 * by now.
 *
 * It doesn't know whether what the device holds is current. That, the flag and
 * everything the recap gives way to are the caller's to check.
 */
function getRecapCandidate(
  sessions: RecapSessions,
  now: RecapNow,
  done: RecapDoneList | undefined,
  draft: RecapDraft | undefined,
): RecapNight | undefined {
  const getOpenNight = (sessionId: DrinkingSessionId | undefined) => {
    if (
      !sessionId ||
      done?.[sessionId] !== undefined ||
      !isRecapNightRunning(sessions, sessionId)
    ) {
      return undefined;
    }
    const night = getRecapNight(sessions, sessionId);
    return night && isRecapKind(night) ? night : undefined;
  };

  const unfinished = getOpenNight(draft?.sessionId);
  if (unfinished && planRecap(unfinished, draft)) {
    return unfinished;
  }
  const night = getOpenNight(getLatestSessionId(sessions, now.time));
  return night && isLastNight(night, now) ? night : undefined;
}

export default getRecapCandidate;
