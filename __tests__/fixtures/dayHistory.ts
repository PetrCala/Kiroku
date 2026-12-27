/**
 * A made-up history for tests about days: 15 months of somebody who logs a lot
 * and travels. No real data. It comes out the same on every run and on every
 * device, and holds what decides a session's day:
 *
 * - sessions logged live at every hour and across midnight, ones entered
 *   afterwards (stamped with midnight, or given hours of their own) and a few
 *   old ones that don't say which they are;
 * - timezones with whole and half hours, one with a half-hour clock change, and
 *   sessions without a timezone;
 * - the nights the clocks change in Prague and New York, month ends, a year end.
 *
 * `dayRecording.json` was made from it before days could start at another hour
 * (see `__tests__/utils/recordDays.ts`). It only uses what that code has too.
 */
import {getStartOfDay, setTimeOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** For the sessions that have no timezone. */
const ACCOUNT_TIMEZONE: SelectedTimezone = 'Europe/Prague';

const FIRST_DAY = Date.parse('2025-09-18');
const LAST_DAY = Date.parse('2026-12-14');

/** The 15th from Santiago to Auckland, so it's the same day on any device. */
const NOW = Date.parse('2026-12-15T10:30:00Z');
const TODAY = '2026-12-15' as DateString;

/** Around month and year ends and clock changes, at an hour like `NOW`'s. */
const OTHER_NOWS = [
  '2025-10-26T10:30:00Z',
  '2025-12-31T10:30:00Z',
  '2026-01-01T10:30:00Z',
  '2026-03-01T10:30:00Z',
  '2026-03-29T10:30:00Z',
  '2026-11-01T10:30:00Z',
].map(Date.parse);

/** For the account's first session, on the same date on any device. */
const FIRST_SESSIONS = [
  '2025-09-17T10:00:00Z',
  '2025-09-18T10:00:00Z',
  '2026-02-01T10:00:00Z',
].map(Date.parse);

const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
  theme: 'system',
} as unknown as Preferences;

const DRINKS = ['beer', 'small_beer', 'wine', 'cocktail', 'weak_shot'] as const;

/** More of a timezone here is more sessions in it. */
const TIMEZONES: Array<SelectedTimezone | undefined> = [
  'Europe/Prague',
  'Europe/Prague',
  'Europe/Prague',
  'Europe/Prague',
  'Europe/Prague',
  undefined,
  'America/New_York',
  'America/Santiago',
  'Asia/Kathmandu',
  'Asia/Kolkata',
  'Australia/Lord_Howe',
  'Pacific/Auckland',
];

/** Sessions that a random history would hardly have, by the instant they start. */
const PICKED: Array<[timezone: SelectedTimezone, starts: string[]]> = [
  [
    'Europe/Prague',
    [
      // The clocks go back: 01:59, 02:30 twice, 05:59, 06:00
      '2025-10-25T23:59:00Z',
      '2025-10-26T00:30:00Z',
      '2025-10-26T01:30:00Z',
      '2025-10-26T04:59:00Z',
      '2025-10-26T05:00:00Z',
      // They go forward: 01:59, 03:00, 05:59, 06:00
      '2026-03-29T00:59:00Z',
      '2026-03-29T01:00:00Z',
      '2026-03-29T03:59:00Z',
      '2026-03-29T04:00:00Z',
      // The end of the year: 23:30, 00:00, 00:30, 05:59, 06:00
      '2025-12-31T22:30:00Z',
      '2025-12-31T23:00:00Z',
      '2025-12-31T23:30:00Z',
      '2026-01-01T04:59:00Z',
      '2026-01-01T05:00:00Z',
      // The end of a month
      '2026-05-31T21:59:00Z',
      '2026-05-31T23:30:00Z',
      '2026-06-01T04:00:00Z',
    ],
  ],
  [
    'America/New_York',
    [
      // The clocks go back: 01:30 twice, 05:59, 06:00
      '2026-11-01T05:30:00Z',
      '2026-11-01T06:30:00Z',
      '2026-11-01T10:59:00Z',
      '2026-11-01T11:00:00Z',
      // They go forward: 01:30, 03:00, 05:59, 06:00
      '2026-03-08T06:30:00Z',
      '2026-03-08T07:00:00Z',
      '2026-03-08T09:59:00Z',
      '2026-03-08T10:00:00Z',
      // The end of the year
      '2026-01-01T04:30:00Z',
      '2026-01-01T06:30:00Z',
    ],
  ],
];

/**
 * Numbers from 0 up to 1, always the same ones. `Math.random` can't be given a
 * seed.
 */
function createRandom(seed: number): () => number {
  const modulus = 2_147_483_647;
  let state = seed;
  return () => {
    state = (state * 48_271) % modulus;
    return state / modulus;
  };
}

function createHistory(): DrinkingSessionList {
  const random = createRandom(20_261_227);
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(random() * items.length)];
  const whole = (from: number, to: number) =>
    from + Math.floor(random() * (to - from + 1));

  const sessions: DrinkingSession[] = [];

  /** Drinks at the given times, one kind each. */
  const drinksAt = (times: number[]): DrinkingSession['drinks'] =>
    Object.fromEntries(times.map(ts => [ts, {[pick(DRINKS)]: whole(1, 4)}]));

  const addLive = (start: number, timezone?: SelectedTimezone) => {
    const minutes = whole(20, 9 * 60);
    const times = Array.from(
      {length: whole(1, 3)},
      () => start + whole(0, minutes) * MINUTE,
    );
    sessions.push({
      start_time: start,
      end_time: start + minutes * MINUTE,
      type: CONST.SESSION.TYPES.LIVE,
      drinks: drinksAt(times),
      ...(timezone && {timezone}),
      ...(random() < 0.05 && {blackout: true}),
    });
  };

  /** Entered afterwards for a day: one stamp, with or without a type. */
  const addEntry = (
    start: number,
    timezone: SelectedTimezone | undefined,
    type: DrinkingSession['type'],
  ) => {
    sessions.push({
      start_time: start,
      end_time: start,
      drinks: drinksAt([start]),
      ...(type && {type}),
      ...(timezone && {timezone}),
    });
  };

  const addSession = (day: DateString) => {
    const timezone = pick(TIMEZONES);
    const zone = timezone ?? ACCOUNT_TIMEZONE;
    const midnight = getStartOfDay(day, zone);
    const noon = midnight + 12 * HOUR;
    const kind = random();
    if (kind < 0.6) {
      const part = random();
      let hour = whole(0, 23);
      if (part < 0.45) {
        hour = whole(17, 23);
      } else if (part < 0.75) {
        hour = whole(0, 7);
      }
      addLive(setTimeOfDay(noon, zone, hour, whole(0, 59)), timezone);
      return;
    }
    if (kind < 0.85) {
      addEntry(midnight, timezone, CONST.SESSION.TYPES.EDIT);
      return;
    }
    if (kind < 0.92) {
      // Given a start and an end by hand
      const start = setTimeOfDay(noon, zone, whole(0, 23), 30);
      sessions.push({
        start_time: start,
        end_time: start + whole(1, 5) * HOUR,
        type: CONST.SESSION.TYPES.EDIT,
        drinks: drinksAt([start, start + HOUR]),
        ...(timezone && {timezone}),
      });
      return;
    }
    // From before sessions had a type
    addEntry(
      random() < 0.5
        ? midnight
        : setTimeOfDay(noon, zone, whole(0, 23), whole(0, 59)),
      timezone,
      undefined,
    );
  };

  for (let day = FIRST_DAY; day <= LAST_DAY; day += DAY) {
    const date = new Date(day).toISOString().slice(0, 10) as DateString;
    const draw = random();
    // Some days without any, and up to four on one
    let count = 0;
    if (draw > 0.97) {
      count = 4;
    } else if (draw > 0.8) {
      count = 3;
    } else if (draw > 0.55) {
      count = 2;
    } else if (draw > 0.25) {
      count = 1;
    }
    Array.from({length: count}).forEach(() => addSession(date));
  }
  PICKED.forEach(([timezone, starts]) =>
    starts.map(Date.parse).forEach(start => addLive(start, timezone)),
  );

  return Object.fromEntries(
    sessions.map((session, index) => [
      `s${String(index + 1).padStart(3, '0')}`,
      session,
    ]),
  );
}

const HISTORY = createHistory();

/**
 * The running session, which the history doesn't have yet. Since 01:15 today in
 * Prague, so above an entry for the day that's just begun.
 */
const LIVE_SESSION: DrinkingSession = {
  id: 'live',
  start_time: Date.parse('2026-12-15T00:15:00Z'),
  end_time: Date.parse('2026-12-15T00:15:00Z'),
  timezone: 'Europe/Prague',
  type: CONST.SESSION.TYPES.LIVE,
  ongoing: true,
  drinks: {
    [Date.parse('2026-12-15T00:20:00Z')]: {beer: 2},
    [Date.parse('2026-12-15T06:20:00Z')]: {wine: 1},
  },
};

export {
  ACCOUNT_TIMEZONE,
  FIRST_SESSIONS,
  HISTORY,
  LIVE_SESSION,
  NOW,
  OTHER_NOWS,
  PREFERENCES,
  TODAY,
};
