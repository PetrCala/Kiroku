import {PALETTES} from '@libs/SessionColorPalettes';
import {getSessionNumbers} from '@libs/SessionNumbers';
import type {SessionNumbers} from '@libs/SessionNumbers';
import {getSessionNight} from '@libs/SessionReplay/night';
import type {SessionNight} from '@libs/SessionReplay/night';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {OWNER, PREFERENCES} from './sessionNights';

/** Nights logged live with their drinks at chosen times (docs/session-replay.md, 8). */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** The evening the nights are on, at midnight UTC. */
const DAY = Date.UTC(2026, 11, 27);

/** A time of the night, "20:05", in UTC. One before noon is after midnight. */
function at(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number);
  return DAY + ((hours < 12 ? hours + 24 : hours) * 60 + minutes) * MINUTE;
}

/** A drink of a timed night: what, when, and how many (one when left out). */
type TimedDrink = [key: DrinkKey, clock: string, count?: number];

/** The prototype's timed night: a pub quiz, logged live from 20:05 to 01:10. */
const PUB_QUIZ: TimedDrink[] = [
  ['beer', '20:05'],
  ['beer', '20:50'],
  ['beer', '21:35'],
  ['beer', '22:25'],
  ['strong_shot', '23:40'],
  ['strong_shot', '23:42'],
  ['cocktail', '00:25'],
  ['beer', '01:05'],
];

/**
 * A session logged live in UTC with these drinks, starting five minutes
 * before the first and ending five minutes after the last. The drinks are
 * `ownerID`'s own, the fixtures' owner when left out.
 */
function timedSession(
  drinks: TimedDrink[],
  overrides: Partial<DrinkingSession> = {},
  ownerID: UserID = OWNER,
): DrinkingSession {
  const entries: Record<string, SessionEntry> = {};
  drinks.forEach(([key, clock, count = 1], index) => {
    entries[`e${String(index).padStart(3, '0')}`] = {
      ts: at(clock),
      key,
      count,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: ownerID,
      target_uid: ownerID,
      created_at: at(clock),
    };
  });
  const times = drinks.map(([, clock]) => at(clock));
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    start_time: Math.min(...times) - 5 * MINUTE,
    end_time: Math.max(...times) + 5 * MINUTE,
    timezone: 'UTC' as SelectedTimezone,
    ongoing: false,
    entries,
    ...overrides,
  };
}

/** "Now": the next afternoon, long after every night here. */
const NOW = at('11:00') + 4 * HOUR;

/** The session's numbers, as its page has them. */
function numbersOf(session: DrinkingSession, now = NOW): SessionNumbers {
  return getSessionNumbers(session, {
    preferences: PREFERENCES,
    palette: PALETTES.classic,
    ownerID: OWNER,
    now,
  });
}

function nightOf(
  session: DrinkingSession,
  now = NOW,
): SessionNight | undefined {
  return getSessionNight(session, numbersOf(session, now), {
    ownerID: OWNER,
    now,
  });
}

function timedNightOf(session: DrinkingSession): SessionNight {
  const night = nightOf(session);
  if (!night) {
    throw new Error('This session should be a timed night.');
  }
  return night;
}

export {at, nightOf, NOW, numbersOf, PUB_QUIZ, timedNightOf, timedSession};
export type {TimedDrink};
