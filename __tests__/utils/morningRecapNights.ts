import type {
  RecapNight,
  RecapNow,
  RecapSessions,
} from '@libs/MorningRecap/types';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import getInstantOf from './getInstantOf';

/**
 * Invented nights to try the morning recap on. They start on Friday 25
 * December 2026 in Prague, and it's 09:12 the next morning, unless one says
 * otherwise.
 */

const USER_ID = 'recap-user';
const FRIDAY = '2026-12-25';
const SATURDAY = '2026-12-26';
const PRAGUE: SelectedTimezone = 'Europe/Prague';

type SampleNight = {
  sessionId: string;
  /** Both copies of the session, as the device holds them */
  sessions: RecapSessions;
  /** The session with its id, ready for `planRecap` */
  night: RecapNight;
  now: RecapNow;
};

type NightOptions = {
  id?: string;
  /** `HH:mm type`, or `yyyy-MM-dd HH:mm type`. Without a day, a time before noon is on the day after. */
  drinks: string[];
  /** When the session started, `HH:mm` or with a day. By default with the first drink. */
  start?: string;
  /** The day of the evening */
  day?: string;
  /** What time it is, `yyyy-MM-dd HH:mm` */
  now?: string;
  timezone?: SelectedTimezone;
  deviceTimezone?: SelectedTimezone;
  /** Anything about the session that's different */
  session?: Partial<DrinkingSession>;
};

function getNextDay(day: string): string {
  return new Date(Date.parse(day) + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/** An instant from `HH:mm` or `yyyy-MM-dd HH:mm`. */
function readTime(text: string, day: string, timezone: string): number {
  const parts = text.split(' ');
  const time = parts[parts.length - 1];
  if (parts.length > 1) {
    return getInstantOf(parts[0], time, timezone);
  }
  const isNextDay = Number(time.slice(0, 2)) < 12;
  return getInstantOf(isNextDay ? getNextDay(day) : day, time, timezone);
}

/** A live session left running, from the drinks logged in it. */
function buildNight({
  id = 'recap-session',
  drinks,
  start,
  day = FRIDAY,
  now = `${SATURDAY} 09:12`,
  timezone = PRAGUE,
  deviceTimezone = timezone,
  session: overrides,
}: NightOptions): SampleNight {
  const entries: SessionEntries = {};
  drinks.forEach((text, index) => {
    const parts = text.split(' ');
    const ts = readTime(parts.slice(0, -1).join(' '), day, timezone);
    entries[`${id}-drink-${String(index).padStart(3, '0')}`] = {
      ts,
      key: parts[parts.length - 1] as DrinkKey,
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: USER_ID,
      target_uid: USER_ID,
      created_at: ts,
    };
  });
  const startTime =
    start === undefined
      ? Math.min(...Object.values(entries).map(({ts}) => ts))
      : readTime(start, day, timezone);
  const session: DrinkingSession = {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: startTime,
    end_time: startTime,
    timezone,
    ongoing: true,
    blackout: false,
    note: '',
    entries,
    ...overrides,
  };
  const night: RecapNight = {...session, id};
  return {
    sessionId: id,
    sessions: {stored: {[id]: session}, live: night},
    night,
    now: {
      time: readTime(now, day, timezone),
      deviceTimezone,
    },
  };
}

const SAMPLE_NIGHTS = {
  /** The prototype's first night: five drinks, one gap of 115 minutes. */
  fiveDrinks: buildNight({
    id: 'five-drinks',
    drinks: [
      '19:35 beer',
      '20:15 beer',
      '21:00 wine',
      '22:55 wine',
      '23:50 strong_shot',
    ],
  }),
  /** The prototype's second night: one beer and nothing after it. */
  oneBeer: buildNight({id: 'one-beer', drinks: ['20:12 beer']}),
  /** One drink that isn't a beer, after midnight. */
  oneLateDrink: buildNight({id: 'one-late-drink', drinks: ['00:20 cocktail']}),
  /** Everything typed in within a minute that evening: one group. */
  typedInAtOnce: buildNight({
    id: 'typed-in-at-once',
    drinks: [
      '21:04 beer',
      '21:04 beer',
      '21:04 beer',
      '21:04 wine',
      '21:05 strong_shot',
    ],
  }),
  /** Three beers every hour: three groups, one drink every 20 minutes. */
  closeGroups: buildNight({
    id: 'close-groups',
    drinks: [
      '20:00 beer',
      '20:00 beer',
      '20:01 beer',
      '21:00 beer',
      '21:00 beer',
      '21:01 beer',
      '22:00 beer',
      '22:00 beer',
      '22:01 beer',
    ],
  }),
  /** Fifteen hours with all seven drink types and three long gaps. */
  longNight: buildNight({
    id: 'long-night',
    drinks: [
      '12:30 small_beer',
      '13:10 beer',
      '15:40 wine',
      '16:20 cocktail',
      '18:05 other',
      '18:45 beer',
      '19:20 beer',
      '20:00 weak_shot',
      '20:30 strong_shot',
      '23:55 beer',
      '01:15 beer',
      '03:20 strong_shot',
    ],
  }),
  /** Starts before midnight and goes on after it. */
  pastMidnight: buildNight({
    id: 'past-midnight',
    drinks: ['23:40 beer', '00:25 beer', '01:10 cocktail', '03:05 strong_shot'],
  }),
} satisfies Record<string, SampleNight>;

export {buildNight, FRIDAY, PRAGUE, readTime, SAMPLE_NIGHTS, SATURDAY, USER_ID};
export type {NightOptions, SampleNight};
