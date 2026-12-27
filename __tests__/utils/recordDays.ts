/**
 * Writes down everything the app tells about the days of the made-up history in
 * `__tests__/fixtures/dayHistory.ts`, short enough to keep in a file and long
 * enough to see what changed.
 *
 * `__tests__/fixtures/dayRecording.json` is what the app said before a day could
 * start at another hour than midnight, and two tests hold today's code to it:
 * `dayRecording.test.ts` and `dayRecordingUnchosen.test.ts`. To check that the
 * recording is honest, run it on the commit before the feature:
 *
 *   git worktree add ../before 94ae76736    (with packages installed in it)
 *   copy these four files into it, to the same places:
 *     __tests__/fixtures/dayHistory.ts
 *     __tests__/fixtures/dayRecording.json
 *     __tests__/utils/recordDays.ts
 *     __tests__/unit/dayRecording.test.ts
 *   bun test __tests__/unit/dayRecording.test.ts
 *
 * With RECORD_DAYS=1 in front the test writes the file instead. So nothing in
 * here may need code that commit doesn't have, or go by the device's timezone.
 */
import {act, renderHook} from '@testing-library/react-native';
import useOwnSessions from '@components/OwnSessionList/useOwnSessions';
import derivePresetRange from '@components/StatsContextProvider/derivePresetRange';
import type {Range} from '@components/StatsContextProvider/types';
import useHomeStats from '@hooks/useHomeStats';
import useLazyMarkedDates from '@hooks/useLazyMarkedDates';
import useUserMonthlyStats from '@hooks/useUserMonthlyStats';
import * as CalendarBounds from '@libs/CalendarBounds';
import {dateStringToDate, dateToDateData} from '@libs/DataHandling';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import formatRelativeDay from '@libs/formatRelativeDay';
import * as SessionName from '@libs/SessionName';
import {buildDrinkEvents} from '@libs/Statistics';
import type {DrinkEvent} from '@libs/Statistics';
import {buildOverviewModel} from '@libs/Statistics/overview';
import type {PeriodSummary, SubPeriodPoint} from '@libs/Statistics/overview';
import buildAfRateSeries from '@libs/Statistics/trends/afRate';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {
  ACCOUNT_TIMEZONE,
  FIRST_SESSIONS,
  HISTORY,
  LIVE_SESSION,
  NOW,
  OTHER_NOWS,
  PREFERENCES,
  TODAY,
} from '../fixtures/dayHistory';
import translateEn from './translateEn';

/** Whose sessions they are. The tests sign this account in. */
const ME = 'me';

/** The first day the history reaches to, and the last one. */
const FIRST = dateStringToDate('2025-09-18' as DateString);
const LAST = dateStringToDate(TODAY);

const MOVED_ID = 'moved';

/** Its offset on 10 June, and the days around its clock changes in 2026. */
const MOVES: Array<{
  timezone: SelectedTimezone;
  offset: string;
  days: string[];
}> = [
  {
    timezone: 'Europe/Prague',
    offset: '+02:00',
    days: [
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
      '2026-10-24',
      '2026-10-25',
      '2026-10-26',
    ],
  },
  {
    timezone: 'America/New_York',
    offset: '-04:00',
    days: [
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ],
  },
  // Its clocks jump over the last hour of a Saturday.
  {
    timezone: 'America/Nuuk',
    offset: '-01:00',
    days: [
      '2026-03-27',
      '2026-03-28',
      '2026-03-29',
      '2026-10-23',
      '2026-10-24',
      '2026-10-25',
    ],
  },
  // And here over the first one of a Sunday.
  {
    timezone: 'America/Santiago',
    offset: '-04:00',
    days: [
      '2026-04-03',
      '2026-04-04',
      '2026-04-05',
      '2026-09-05',
      '2026-09-06',
      '2026-09-07',
    ],
  },
  {
    timezone: 'Pacific/Auckland',
    offset: '+12:00',
    days: [
      '2026-04-04',
      '2026-04-05',
      '2026-04-06',
      '2026-09-26',
      '2026-09-27',
      '2026-09-28',
    ],
  },
];

type DayRecording = {
  /** Another history can't be compared with the recording at all. */
  history: {sessions: number; checksum: number};

  /**
   * By id: the day and how long ago it was | week, weekday (0 is Monday), and
   * `w` on a weekend | the hours of the drinks | the name in English | in Czech
   */
  sessions: Record<string, string>;

  /** By month: its units, then for each day with sessions `day=units color:ids`. */
  calendar: Record<string, string>;

  /** By month: the numbers on a profile, and the ones of the month before. */
  months: Record<string, string>;

  /** The numbers on Home, with the running session. */
  home: string;

  /** The Statistics tab, by range. */
  overview: Record<string, string>;

  /** By month: the alcohol-free rate on each of its days, in percent. */
  alcoholFreeRate: Record<string, string>;

  /** The ids in the list of all own sessions, from the newest on. */
  list: string;

  lastSession: string;

  /** By the time it is: the calendar's last day without and with the running session. */
  lastCalendarDay: Record<string, string>;

  /** By the account's first session: the day tracking started. */
  trackingStartDay: Record<string, string>;

  /**
   * Sessions moved to days on which the clocks change and the ones next to them.
   * By timezone, clock time and type: `day=start`, the start in UTC.
   */
  moved: Record<string, string>;
};

/**
 * What asks for a session's day takes the hour that day starts at as its last
 * argument. The code before that has no such argument and leaves it unread.
 */
type WithHour = (...args: unknown[]) => unknown;

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function getChecksum(text: string): number {
  let checksum = 7;
  for (let index = 0; index < text.length; index += 1) {
    checksum = (checksum * 31 + text.charCodeAt(index)) % 2_147_483_647;
  }
  return checksum;
}

/** The hour is the second argument here, where the old code has the language. */
function getName(
  session: DrinkingSession,
  dayStartHour: number,
  locale: Locale,
): string {
  const name = SessionName.getDefaultSessionName as WithHour;
  return String(
    name.length > 1
      ? name(session, dayStartHour, locale)
      : name(session, locale),
  );
}

function writeSummary(summary: PeriodSummary | null): string {
  if (!summary) {
    return 'none';
  }
  const {green, yellow, orange, red} = summary.distribution;
  return [
    `${summary.elapsedDays} days`,
    `${round(summary.totalUnits)} units`,
    `${summary.sessions} sessions`,
    `${summary.drinkingDays}+${summary.afDays}`,
    `streak ${summary.longestDryStreak}`,
    `most ${round(summary.heaviestDay)}`,
    `per day ${round(summary.avgUnitsPerDrinkingDay)}`,
    `per month ${round(summary.monthlyAvgUnits)}`,
    `over ${summary.daysOverYellow}/${summary.daysOverOrange}`,
    `bands ${green}/${yellow}/${orange}/${red}`,
  ].join(', ');
}

const writePeriods = (periods: SubPeriodPoint[]) =>
  periods.map(({key, units}) => `${key}=${round(units)}`).join(' ');

function buildEvents(dayStartHour: number): DrinkEvent[] {
  return (buildDrinkEvents as WithHour)(
    {[ME]: HISTORY},
    PREFERENCES.drinks_to_units,
    CONST.DRINK_DEFAULTS,
    ACCOUNT_TIMEZONE,
    1,
    dayStartHour,
  ) as DrinkEvent[];
}

function recordSessions(
  events: DrinkEvent[],
  dayStartHour: number,
): DayRecording['sessions'] {
  const eventsBySession = new Map<string, DrinkEvent[]>();
  events.forEach(event => {
    const others = eventsBySession.get(event.sessionId) ?? [];
    eventsBySession.set(event.sessionId, [...others, event]);
  });
  const getSessionDay = DSUtils.getSessionDay as WithHour;

  return Object.fromEntries(
    Object.entries(HISTORY).map(([id, session]) => {
      const day = getSessionDay(session, dayStartHour) as DateString;
      const drinks = eventsBySession.get(id) ?? [];
      const [first] = drinks;
      const relative = formatRelativeDay(
        day,
        TODAY,
        translateEn as Parameters<typeof formatRelativeDay>[2],
      );
      // The statistics find the day on their own, so a difference shows here.
      const otherDay = first?.localDay === day ? '' : ` != ${first?.localDay}`;
      return [
        id,
        [
          `${day}${otherDay} ${relative}`,
          `${first?.localIsoWeek} ${first?.localDow}${first?.isWeekend ? 'w' : ''}`,
          drinks.map(({localHour}) => localHour).join(','),
          getName(session, dayStartHour, CONST.LOCALES.EN),
          getName(session, dayStartHour, CONST.LOCALES.CS_CZ),
        ].join(' | '),
      ];
    }),
  );
}

function recordOverview(events: DrinkEvent[]): DayRecording['overview'] {
  const ranges = [
    ...Array.from({length: 12}, (_, back) => ({preset: 'W', back}) as const),
    ...Array.from({length: 3}, (_, back) => ({preset: '6M', back}) as const),
    ...Array.from({length: 2}, (_, back) => ({preset: 'Y', back}) as const),
    {preset: 'All', back: 0} as const,
  ];
  return Object.fromEntries(
    ranges.map(({preset, back}) => {
      const {start, end} = derivePresetRange({
        preset,
        now: LAST,
        offset: -back,
        earliestSessionAt: FIRST,
      });
      const range: Range = {
        start,
        end,
        preset,
        offset: -back,
        isPageable: preset !== 'All',
        canGoPrev: true,
        canGoNext: back > 0,
        isLatest: back === 0,
      };
      const {current, subPeriods} = buildOverviewModel(
        events,
        range,
        null,
        LAST,
        PREFERENCES.units_to_colors,
      );
      return [
        `${preset} -${back}`,
        `${writeSummary(current)} | ${writePeriods(subPeriods)}`,
      ];
    }),
  );
}

function recordAlcoholFreeRate(
  events: DrinkEvent[],
): DayRecording['alcoholFreeRate'] {
  const byMonth: Record<string, string[]> = {};
  buildAfRateSeries(events, FIRST, LAST).forEach(({date, rate}) => {
    (byMonth[date.slice(0, 7)] ??= []).push(String(rate));
  });
  return Object.fromEntries(
    Object.entries(byMonth).map(([month, rates]) => [month, rates.join(' ')]),
  );
}

function recordBounds(
  dayStartHour: number,
): Pick<DayRecording, 'lastCalendarDay' | 'trackingStartDay'> {
  const getLastCalendarDay = CalendarBounds.getLastCalendarDay as WithHour;
  const getTrackingStartDay = CalendarBounds.getTrackingStartDay as WithHour;

  const lastCalendarDay = Object.fromEntries(
    [...OTHER_NOWS, NOW].map(now => {
      jest.setSystemTime(now);
      const day = new Date(now).toISOString().slice(0, 10) as DateString;
      const today = dateStringToDate(day).getTime();
      const days = [undefined, {...LIVE_SESSION, start_time: now - 60_000}].map(
        live => getLastCalendarDay(today, HISTORY, live, dayStartHour),
      );
      return [day, days.join(' ')];
    }),
  );
  jest.setSystemTime(NOW);
  const trackingStartDay = Object.fromEntries(
    [undefined, ...FIRST_SESSIONS].map(firstSession => [
      firstSession ? new Date(firstSession).toISOString() : 'unknown',
      String(getTrackingStartDay(firstSession, HISTORY, dayStartHour)),
    ]),
  );
  return {lastCalendarDay, trackingStartDay};
}

/** Lets Onyx answer and every timer due run. */
const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(1500);
  });

/** The months from the first one on, as the calendar's `DateData`. */
function getMonths() {
  return Array.from({length: 16}, (_, index) =>
    dateToDateData(new Date(2025, 8 + index, 1, 12)),
  );
}

/** What the screens show: these take the hour from the preferences by themselves. */
async function recordHooks(
  preferences: typeof PREFERENCES,
): Promise<Pick<DayRecording, 'calendar' | 'months' | 'home' | 'list'>> {
  const calendar = renderHook(() =>
    useLazyMarkedDates(ME, HISTORY, preferences, LIVE_SESSION, {
      deriveDownToOldestSession: true,
    }),
  );
  await settle();
  const calendarMonths = calendar.result.current.calendarMonths.map(
    (month): [string, string] => [
      month.monthKey,
      [
        round(month.totalUnits),
        ...Array.from(month.entriesByDay, ([day, entries]) => {
          const cell = month.dayData.get(day);
          const ids = entries.map(({sessionId}) => sessionId).join(',');
          return `${day.slice(8)}=${round(cell?.units ?? 0)} ${cell?.marking.color}:${ids}`;
        }),
      ].join(' | '),
    ],
  );
  calendar.unmount();

  const months: DayRecording['months'] = {};
  const profile = renderHook(
    ({visibleDate}: {visibleDate: ReturnType<typeof dateToDateData>}) =>
      useUserMonthlyStats({
        userID: ME,
        visibleDate,
        drinkingSessionData: HISTORY,
        preferences,
        isLoading: false,
      }),
    {initialProps: {visibleDate: getMonths()[0]}},
  );
  getMonths().forEach(visibleDate => {
    profile.rerender({visibleDate});
    const {current, previous, subPeriods} = profile.result.current;
    months[visibleDate.dateString.slice(0, 7)] = [
      writeSummary(current),
      writeSummary(previous),
      writePeriods(subPeriods),
    ].join(' | ');
  });
  profile.unmount();

  const home = renderHook(() => useHomeStats(dateToDateData(LAST)));
  await settle();
  const {current, previous, liveExtraUnits} = home.result.current;
  home.unmount();

  const list = renderHook(() => useOwnSessions(ME));
  await settle();
  const ids = list.result.current.items.map(({sessionId}) => sessionId);
  list.unmount();

  return {
    calendar: Object.fromEntries(calendarMonths),
    months,
    home: [
      writeSummary(current),
      writeSummary(previous),
      `live ${round(liveExtraUnits)}`,
    ].join(' | '),
    list: ids.join(' '),
  };
}

/**
 * Where a session starts once it's moved to another day, through the action the
 * date screen calls, so that it's what the app does in either version.
 */
function recordMoves(): DayRecording['moved'] {
  const moved: DayRecording['moved'] = {};
  const move = (session: DrinkingSession, day: string) => {
    // Not awaited: the action has the session ready at once, and what it waits
    // for is the storage, which stands still with the clock.
    DS.updateSessionDate(MOVED_ID, session, day as DateString);
    const start = DSUtils.getDrinkingSessionData(MOVED_ID)?.start_time;
    return new Date(start ?? 0).toISOString().slice(0, 16);
  };
  MOVES.forEach(({timezone, offset, days}) =>
    ['00:00', '00:30', '01:30', '02:30', '12:00', '23:30'].forEach(time =>
      [CONST.SESSION.TYPES.LIVE, CONST.SESSION.TYPES.EDIT].forEach(type => {
        const startTime = Date.parse(`2026-06-10T${time}:00${offset}`);
        const session = {
          start_time: startTime,
          end_time: startTime + 60_000,
          timezone,
          type,
        };
        moved[`${timezone} ${time} ${type}`] = days
          .map(day => `${day}=${move(session, day)}`)
          .join(' ');
      }),
    ),
  );
  return moved;
}

/**
 * The recording. The caller sets the clock to `NOW` with fake timers, signs `ME`
 * in, and has the history, the running session and the preferences in Onyx.
 *
 * @param dayStartHour The hour of whoever these preferences belong to, for the
 * functions that are given it.
 */
async function recordDays(
  preferences: typeof PREFERENCES,
  dayStartHour: number,
): Promise<DayRecording> {
  const events = buildEvents(dayStartHour);
  const last = (DSUtils.getLastSession as WithHour)(HISTORY, dayStartHour) as
    {sessionId: string} | undefined;
  const bounds = recordBounds(dayStartHour);
  const hooks = await recordHooks(preferences);
  const moved = recordMoves();
  await settle();
  return {
    history: {
      sessions: Object.keys(HISTORY).length,
      checksum: getChecksum(JSON.stringify(HISTORY)),
    },
    lastSession: last?.sessionId ?? 'none',
    ...bounds,
    home: hooks.home,
    months: hooks.months,
    overview: recordOverview(events),
    alcoholFreeRate: recordAlcoholFreeRate(events),
    calendar: hooks.calendar,
    list: hooks.list,
    sessions: recordSessions(events, dayStartHour),
    moved,
  };
}

export default recordDays;
export {ME};
export type {DayRecording};
