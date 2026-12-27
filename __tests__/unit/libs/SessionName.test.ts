import {
  getDefaultSessionName,
  getSessionDisplayName,
  resolveSessionRename,
} from '@libs/SessionName';
import type {NameableSession} from '@libs/SessionName';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type {DrinkingSession} from '@src/types/onyx';
import CONST from '@src/CONST';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const PRAGUE = 'Europe/Prague' as const;
const TOKYO = 'Asia/Tokyo' as const;
const NEW_YORK = 'America/New_York' as const;
const UTC = 'UTC' as SelectedTimezone;

const HOUR_MS = 3_600_000;

const PRAGUE_SUMMER = '+02:00';
const PRAGUE_WINTER = '+01:00';
const TOKYO_OFFSET = '+09:00';

/** The instant a clock that far from UTC reads `local` ("2026-09-18 20:00"). */
function at(local: string, offset = PRAGUE_SUMMER): number {
  return Date.parse(`${local.replace(' ', 'T')}:00${offset}`);
}

/** A live session started at `local`, still running. */
function live(
  local: string,
  timezone: SelectedTimezone = PRAGUE,
  offset = PRAGUE_SUMMER,
): NameableSession {
  const start = at(local, offset);
  return {
    start_time: start,
    end_time: start,
    timezone,
    ongoing: true,
    type: CONST.SESSION.TYPES.LIVE,
  };
}

/**
 * A session entered after the fact for a day: one stamp for start and end, as
 * `getNewSessionToEdit` makes it.
 */
function afterTheFact(
  local: string,
  timezone: SelectedTimezone = PRAGUE,
  offset = PRAGUE_SUMMER,
): NameableSession {
  const stamp = at(local, offset);
  return {
    start_time: stamp,
    end_time: stamp,
    timezone,
    type: CONST.SESSION.TYPES.EDIT,
  };
}

function names(session: NameableSession): [string, string] {
  return [
    getDefaultSessionName(session, 0, 'en'),
    getDefaultSessionName(session, 0, 'cs_cz'),
  ];
}

describe('getDefaultSessionName', () => {
  // 2026-09-18 is a Friday.

  describe('a session with a time of day', () => {
    it.each([
      ['2026-09-18 06:00', 'Friday morning', 'Páteční ráno'],
      ['2026-09-18 10:59', 'Friday morning', 'Páteční ráno'],
      ['2026-09-18 11:00', 'Friday lunchtime', 'Páteční poledne'],
      ['2026-09-18 13:59', 'Friday lunchtime', 'Páteční poledne'],
      ['2026-09-18 14:00', 'Friday afternoon', 'Páteční odpoledne'],
      ['2026-09-18 16:59', 'Friday afternoon', 'Páteční odpoledne'],
      ['2026-09-18 17:00', 'Friday evening', 'Páteční večer'],
      ['2026-09-18 20:00', 'Friday evening', 'Páteční večer'],
      ['2026-09-18 21:59', 'Friday evening', 'Páteční večer'],
      ['2026-09-18 22:00', 'Friday night', 'Páteční noc'],
      ['2026-09-18 23:59', 'Friday night', 'Páteční noc'],
    ])('started at %s is "%s" / "%s"', (local, english, czech) => {
      expect(names(live(local))).toEqual([english, czech]);
    });

    it.each([
      ['2026-09-19 00:00', 'Friday night', 'Páteční noc'],
      ['2026-09-19 01:00', 'Friday night', 'Páteční noc'],
      ['2026-09-19 05:59', 'Friday night', 'Páteční noc'],
      ['2026-09-19 06:00', 'Saturday morning', 'Sobotní ráno'],
      // The step back wraps around the week in both directions.
      ['2026-09-20 01:00', 'Saturday night', 'Sobotní noc'],
      ['2026-09-21 00:30', 'Sunday night', 'Nedělní noc'],
    ])(
      'counts the hours after midnight to the night before: %s is "%s" / "%s"',
      (local, english, czech) => {
        expect(names(live(local))).toEqual([english, czech]);
      },
    );

    it.each([
      ['2026-09-20 20:00', 'Sunday evening', 'Nedělní večer'],
      ['2026-09-21 20:00', 'Monday evening', 'Pondělní večer'],
      ['2026-09-22 20:00', 'Tuesday evening', 'Úterní večer'],
      ['2026-09-23 20:00', 'Wednesday evening', 'Středeční večer'],
      ['2026-09-24 20:00', 'Thursday evening', 'Čtvrteční večer'],
      ['2026-09-25 20:00', 'Friday evening', 'Páteční večer'],
      ['2026-09-26 20:00', 'Saturday evening', 'Sobotní večer'],
    ])('names every weekday: %s is "%s" / "%s"', (local, english, czech) => {
      expect(names(live(local))).toEqual([english, czech]);
    });

    it('is the same for a live session after it ends', () => {
      const start = at('2026-09-19 01:00');
      const ended: NameableSession = {
        start_time: start,
        end_time: start + 2 * HOUR_MS,
        timezone: PRAGUE,
        ongoing: false,
        type: CONST.SESSION.TYPES.LIVE,
      };
      expect(names(ended)).toEqual(['Friday night', 'Páteční noc']);
    });

    it('is the same for a live session that ended right away', () => {
      const start = at('2026-09-18 20:00');
      expect(
        names({
          start_time: start,
          end_time: start,
          timezone: PRAGUE,
          type: CONST.SESSION.TYPES.LIVE,
        }),
      ).toEqual(['Friday evening', 'Páteční večer']);
    });

    it('goes by the start alone, wherever the session ends', () => {
      const start = at('2026-09-18 16:30');
      const longAfternoon: NameableSession = {
        start_time: start,
        end_time: start + 18 * HOUR_MS,
        timezone: PRAGUE,
        type: CONST.SESSION.TYPES.LIVE,
      };
      expect(names(longAfternoon)).toEqual([
        'Friday afternoon',
        'Páteční odpoledne',
      ]);
    });

    it('names an after-the-fact session by its start once it has real times', () => {
      const start = at('2026-09-18 19:30');
      const timed: NameableSession = {
        start_time: start,
        end_time: start + 4 * HOUR_MS,
        timezone: PRAGUE,
        type: CONST.SESSION.TYPES.EDIT,
      };
      expect(names(timed)).toEqual(['Friday evening', 'Páteční večer']);
    });
  });

  describe('a session with a day only', () => {
    it.each([
      // Where the day-entry path stamps them: at or just after midnight.
      ['2026-09-19 00:00'],
      ['2026-09-19 01:00'],
      ['2026-09-19 02:00'],
      ['2026-09-19 02:59'],
      // And any other hour, which means just as little.
      ['2026-09-19 13:20'],
      ['2026-09-19 23:59'],
    ])('stamped %s keeps its own day, with no part of day', local => {
      expect(names(afterTheFact(local))).toEqual(['Saturday', 'Sobota']);
    });

    it.each([
      ['2026-09-20 01:00', 'Sunday', 'Neděle'],
      ['2026-09-21 01:00', 'Monday', 'Pondělí'],
      ['2026-09-22 01:00', 'Tuesday', 'Úterý'],
      ['2026-09-23 01:00', 'Wednesday', 'Středa'],
      ['2026-09-24 01:00', 'Thursday', 'Čtvrtek'],
      ['2026-09-25 01:00', 'Friday', 'Pátek'],
      ['2026-09-26 01:00', 'Saturday', 'Sobota'],
    ])('names every weekday: %s is "%s" / "%s"', (local, english, czech) => {
      expect(names(afterTheFact(local))).toEqual([english, czech]);
    });

    it('covers a session with no end and no type', () => {
      expect(
        names({start_time: at('2026-09-19 01:00'), timezone: PRAGUE}),
      ).toEqual(['Saturday', 'Sobota']);
    });

    it('covers a session that ends before it starts', () => {
      const start = at('2026-09-19 20:00');
      expect(
        names({
          start_time: start,
          end_time: start - HOUR_MS,
          timezone: PRAGUE,
        }),
      ).toEqual(['Saturday', 'Sobota']);
    });
  });

  it('is empty for half a session, with no start yet', () => {
    const half = {timezone: PRAGUE} as NameableSession;
    expect(names(half)).toEqual(['', '']);
  });

  describe('timezones', () => {
    it('reads the day and the hour in the session timezone, not the device one', () => {
      // One instant, three sessions: Friday 22:30 UTC is Saturday 07:30 in
      // Tokyo and Friday 18:30 in New York.
      const instant = Date.UTC(2026, 8, 18, 22, 30);
      const session = (timezone: SelectedTimezone): NameableSession => ({
        start_time: instant,
        end_time: instant,
        timezone,
        ongoing: true,
      });
      expect(names(session(TOKYO))).toEqual([
        'Saturday morning',
        'Sobotní ráno',
      ]);
      expect(names(session(UTC))).toEqual(['Friday night', 'Páteční noc']);
      expect(names(session(NEW_YORK))).toEqual([
        'Friday evening',
        'Páteční večer',
      ]);
    });

    it('steps back to the night before in the session timezone', () => {
      // Saturday 01:00 in Tokyo is still Friday afternoon in UTC.
      expect(names(live('2026-09-19 01:00', TOKYO, TOKYO_OFFSET))).toEqual([
        'Friday night',
        'Páteční noc',
      ]);
    });

    it('keeps the picked day of a day-only session in its timezone', () => {
      // Saturday 00:30 in Tokyo is Friday in UTC and in Prague.
      expect(
        names(afterTheFact('2026-09-19 00:30', TOKYO, TOKYO_OFFSET)),
      ).toEqual(['Saturday', 'Sobota']);
    });

    it('names the right night across a daylight saving change', () => {
      // Clocks in Prague go forward on Sunday 2026-03-29 (a 23-hour day) and
      // back on Sunday 2026-10-25 (a 25-hour day).
      expect(names(live('2026-03-29 03:30'))).toEqual([
        'Saturday night',
        'Sobotní noc',
      ]);
      expect(names(live('2026-03-30 00:30'))).toEqual([
        'Sunday night',
        'Nedělní noc',
      ]);
      expect(names(live('2026-10-25 05:30', PRAGUE, PRAGUE_WINTER))).toEqual([
        'Saturday night',
        'Sobotní noc',
      ]);
      expect(names(live('2026-10-26 00:30', PRAGUE, PRAGUE_WINTER))).toEqual([
        'Sunday night',
        'Nedělní noc',
      ]);
    });

    it('reads a session without one like the rest of the app does', () => {
      // Nobody is signed in here, so that's the device's.
      const session = live('2026-09-18 20:00');
      expect(names({...session, timezone: undefined})).toEqual(
        names({...session, timezone: getDeviceTimezone()}),
      );
    });
  });
});

describe('a default name for somebody whose day starts at another hour', () => {
  // 2026-09-18 is a Friday.
  const nameAt = (local: string, dayStartHour: DayStartHour) =>
    getDefaultSessionName(live(local), dayStartHour, 'en');

  it.each<[string, DayStartHour, string]>([
    ['2026-09-19 03:59', 4, 'Friday night'],
    ['2026-09-19 04:00', 4, 'Saturday morning'],
    ['2026-09-19 05:00', 4, 'Saturday morning'],
    ['2026-09-19 00:30', 6, 'Friday night'],
    ['2026-09-19 05:59', 6, 'Friday night'],
    ['2026-09-19 06:00', 6, 'Saturday morning'],
    ['2026-09-19 07:00', 8, 'Friday night'],
    ['2026-09-19 08:00', 8, 'Saturday morning'],
    ['2026-09-19 11:59', 12, 'Friday night'],
    ['2026-09-19 12:00', 12, 'Saturday lunchtime'],
    ['2026-09-19 00:30', 1, 'Friday night'],
    ['2026-09-19 01:00', 1, 'Saturday morning'],
    // Over the weekend's end and with the evening untouched
    ['2026-09-21 01:00', 6, 'Sunday night'],
    ['2026-09-18 22:00', 6, 'Friday night'],
    ['2026-09-18 21:59', 6, 'Friday evening'],
  ])('at %s with %i is "%s"', (local, dayStartHour, expected) => {
    expect(nameAt(local, dayStartHour)).toBe(expected);
  });

  it('is what it is on midnight at every hour with 6, for a live session', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const session = live(`2026-09-19 ${String(hour).padStart(2, '0')}:30`);
      expect(getDefaultSessionName(session, 6, 'en')).toBe(
        getDefaultSessionName(session, 0, 'en'),
      );
      expect(getDefaultSessionName(session, 6, 'cs_cz')).toBe(
        getDefaultSessionName(session, 0, 'cs_cz'),
      );
    }
  });

  it('leaves a session entered for a day on that day', () => {
    const dayOnly = afterTheFact('2026-09-19 00:05');
    expect(getDefaultSessionName(dayOnly, 6, 'en')).toBe('Saturday');
    // With times of its own it's that day's night, as it's entered.
    const timed = afterTheFact('2026-09-19 01:00');
    expect(
      getDefaultSessionName(
        {...timed, end_time: timed.start_time + HOUR_MS},
        6,
        'en',
      ),
    ).toBe('Saturday night');
  });

  it("goes by the session's clock on the nights the clocks change", () => {
    // 05:59 and 06:00 in Prague on both Sundays
    const nameOf = (instant: string) =>
      getDefaultSessionName(
        {
          start_time: Date.parse(instant),
          end_time: Date.parse(instant),
          timezone: PRAGUE,
          type: CONST.SESSION.TYPES.LIVE,
        },
        6,
        'en',
      );
    expect(nameOf('2026-03-29T03:59:00Z')).toBe('Saturday night');
    expect(nameOf('2026-03-29T04:00:00Z')).toBe('Sunday morning');
    expect(nameOf('2026-10-25T04:59:00Z')).toBe('Saturday night');
    expect(nameOf('2026-10-25T05:00:00Z')).toBe('Sunday morning');
  });

  it('is taken off again when it is typed over a name', () => {
    const early = {...live('2026-09-19 07:00'), name: 'Bar crawl'};
    expect(
      resolveSessionRename(early as DrinkingSession, 'Friday night', 8, 'en'),
    ).toEqual({type: 'rename', name: ''});
    expect(
      resolveSessionRename(early as DrinkingSession, 'Friday night', 0, 'en'),
    ).toEqual({type: 'rename', name: 'Friday night'});
  });
});

describe('getSessionDisplayName', () => {
  // 2026-09-18 is a Friday. 19:00 UTC is 21:00 in Prague (CEST).
  const fridayEvening = Date.UTC(2026, 8, 18, 19, 0);
  const session = (extra: Partial<DrinkingSession> = {}): DrinkingSession => ({
    start_time: fridayEvening,
    end_time: fridayEvening + 2 * HOUR_MS,
    timezone: PRAGUE,
    type: CONST.SESSION.TYPES.LIVE,
    ...extra,
  });

  it('prefers the stored name', () => {
    expect(getSessionDisplayName(session({name: 'Bar crawl'}), 0, 'en')).toBe(
      'Bar crawl',
    );
  });

  it('falls back to the generated default without a name', () => {
    expect(getSessionDisplayName(session(), 0, 'en')).toBe('Friday evening');
    expect(getSessionDisplayName(session(), 0, 'cs_cz')).toBe('Páteční večer');
  });

  it('falls back to the weekday for a session entered after the fact', () => {
    const dayOnly = session({
      start_time: at('2026-09-19 01:00'),
      end_time: at('2026-09-19 01:00'),
      type: CONST.SESSION.TYPES.EDIT,
    });
    expect(getSessionDisplayName(dayOnly, 0, 'en')).toBe('Saturday');
    expect(getSessionDisplayName(dayOnly, 0, 'cs_cz')).toBe('Sobota');
  });

  it('falls back for a blank or whitespace-only name', () => {
    expect(getSessionDisplayName(session({name: ''}), 0, 'en')).toBe(
      'Friday evening',
    );
    expect(getSessionDisplayName(session({name: '   '}), 0, 'en')).toBe(
      'Friday evening',
    );
  });

  it('trims a stored name', () => {
    expect(
      getSessionDisplayName(session({name: '  Bar crawl  '}), 0, 'en'),
    ).toBe('Bar crawl');
  });

  it('is empty without a session', () => {
    expect(getSessionDisplayName(undefined, 0, 'en')).toBe('');
  });
});

describe('resolveSessionRename', () => {
  // 2026-09-18 is a Friday. 19:00 UTC is 21:00 in Prague (CEST).
  const fridayEvening = Date.UTC(2026, 8, 18, 19, 0);
  const session = (extra: Partial<DrinkingSession> = {}): DrinkingSession => ({
    start_time: fridayEvening,
    end_time: fridayEvening + 2 * HOUR_MS,
    timezone: PRAGUE,
    type: CONST.SESSION.TYPES.LIVE,
    ...extra,
  });

  it('renames to what was typed, trimmed', () => {
    expect(resolveSessionRename(session(), '  Pub quiz ', 0, 'en')).toEqual({
      type: 'rename',
      name: 'Pub quiz',
    });
  });

  it('changes nothing when the field is left empty', () => {
    const named = session({name: 'Bar crawl'});
    expect(resolveSessionRename(named, '', 0, 'en')).toEqual({
      type: 'unchanged',
    });
    expect(resolveSessionRename(named, '   ', 0, 'en')).toEqual({
      type: 'unchanged',
    });
  });

  it('changes nothing when the name is left as it reads', () => {
    expect(
      resolveSessionRename(session({name: 'Bar crawl'}), 'Bar crawl', 0, 'en'),
    ).toEqual({type: 'unchanged'});
    // An unnamed session opens on its generated default. Leaving that alone
    // must not store it.
    expect(resolveSessionRename(session(), 'Friday evening', 0, 'en')).toEqual({
      type: 'unchanged',
    });
  });

  it('clears a stored name when the default is typed back over it', () => {
    expect(
      resolveSessionRename(
        session({name: 'Bar crawl'}),
        'Friday evening',
        0,
        'en',
      ),
    ).toEqual({type: 'rename', name: ''});
  });

  it('refuses a name the session-name rules reject', () => {
    expect(resolveSessionRename(session(), 'fuck this', 0, 'en')).toEqual({
      type: 'invalid',
    });
  });
});
