import {fromZonedTime} from 'date-fns-tz';
import {
  getDefaultSessionName,
  getSessionDisplayName,
  getPartOfDay,
  hasTimeOfDay,
  resolveSessionRename,
} from '@libs/SessionName';
import type {NameableSession} from '@libs/SessionName';
import type {DrinkingSession} from '@src/types/onyx';
import CONST from '@src/CONST';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const PRAGUE = 'Europe/Prague' as const;
const TOKYO = 'Asia/Tokyo' as const;
const NEW_YORK = 'America/New_York' as const;
const UTC = 'UTC' as SelectedTimezone;

const HOUR_MS = 3_600_000;

/** The instant a wall clock in `timezone` reads `local` ("2026-09-18 20:00"). */
function at(local: string, timezone: SelectedTimezone = PRAGUE): number {
  return fromZonedTime(local, timezone).getTime();
}

/** A live session started at `local`, still running. */
function live(
  local: string,
  timezone: SelectedTimezone = PRAGUE,
): NameableSession {
  const start = at(local, timezone);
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
): NameableSession {
  const stamp = at(local, timezone);
  return {
    start_time: stamp,
    end_time: stamp,
    timezone,
    type: CONST.SESSION.TYPES.EDIT,
  };
}

function names(session: NameableSession): [string, string] {
  return [
    getDefaultSessionName(session, 'en'),
    getDefaultSessionName(session, 'cs_cz'),
  ];
}

describe('getPartOfDay', () => {
  it('splits the day at the configured hours', () => {
    const start = CONST.SESSION.PART_OF_DAY_START;
    expect(getPartOfDay(start.MORNING)).toBe('morning');
    expect(getPartOfDay(start.LUNCHTIME - 1)).toBe('morning');
    expect(getPartOfDay(start.LUNCHTIME)).toBe('lunchtime');
    expect(getPartOfDay(start.AFTERNOON - 1)).toBe('lunchtime');
    expect(getPartOfDay(start.AFTERNOON)).toBe('afternoon');
    expect(getPartOfDay(start.EVENING - 1)).toBe('afternoon');
    expect(getPartOfDay(start.EVENING)).toBe('evening');
    expect(getPartOfDay(start.NIGHT - 1)).toBe('evening');
    expect(getPartOfDay(start.NIGHT)).toBe('night');
    expect(getPartOfDay(23)).toBe('night');
    expect(getPartOfDay(0)).toBe('night');
    expect(getPartOfDay(start.MORNING - 1)).toBe('night');
  });
});

describe('hasTimeOfDay', () => {
  const start = at('2026-09-18 20:00');

  it('is true for a running session, whose end still equals its start', () => {
    expect(
      hasTimeOfDay({start_time: start, end_time: start, ongoing: true}),
    ).toBe(true);
  });

  it('is true for a finished live session, however short', () => {
    expect(
      hasTimeOfDay({
        start_time: start,
        end_time: start,
        type: CONST.SESSION.TYPES.LIVE,
      }),
    ).toBe(true);
  });

  it('is false for a session entered after the fact, with one stamp', () => {
    expect(hasTimeOfDay(afterTheFact('2026-09-19 01:00'))).toBe(false);
  });

  it('is true for an after-the-fact session once its start and end differ', () => {
    expect(
      hasTimeOfDay({
        start_time: start,
        end_time: start + 3 * HOUR_MS,
        type: CONST.SESSION.TYPES.EDIT,
      }),
    ).toBe(true);
  });

  it('is false when nothing says the start is a real time', () => {
    // No type and no end, or an end before the start.
    expect(hasTimeOfDay({start_time: start})).toBe(false);
    expect(hasTimeOfDay({start_time: start, end_time: start - HOUR_MS})).toBe(
      false,
    );
  });
});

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
      expect(names(live('2026-09-19 01:00', TOKYO))).toEqual([
        'Friday night',
        'Páteční noc',
      ]);
    });

    it('keeps the picked day of a day-only session in its timezone', () => {
      // Saturday 00:30 in Tokyo is Friday in UTC and in Prague.
      expect(names(afterTheFact('2026-09-19 00:30', TOKYO))).toEqual([
        'Saturday',
        'Sobota',
      ]);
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
      expect(names(live('2026-10-25 05:30'))).toEqual([
        'Saturday night',
        'Sobotní noc',
      ]);
      expect(names(live('2026-10-26 00:30'))).toEqual([
        'Sunday night',
        'Nedělní noc',
      ]);
    });

    it('falls back to the default timezone without one', () => {
      const start = Date.UTC(2026, 8, 18, 12, 0);
      const name = getDefaultSessionName(
        {start_time: start, end_time: start, ongoing: true},
        'en',
      );
      // Noon UTC on a Friday is Friday everywhere but the far Pacific, where
      // it is already Saturday.
      expect(name).toMatch(
        /^(Thursday|Friday|Saturday) (morning|lunchtime|afternoon|evening|night)$/,
      );
    });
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
    expect(getSessionDisplayName(session({name: 'Bar crawl'}), 'en')).toBe(
      'Bar crawl',
    );
  });

  it('falls back to the generated default without a name', () => {
    expect(getSessionDisplayName(session(), 'en')).toBe('Friday evening');
    expect(getSessionDisplayName(session(), 'cs_cz')).toBe('Páteční večer');
  });

  it('falls back to the weekday for a session entered after the fact', () => {
    const dayOnly = session({
      start_time: at('2026-09-19 01:00'),
      end_time: at('2026-09-19 01:00'),
      type: CONST.SESSION.TYPES.EDIT,
    });
    expect(getSessionDisplayName(dayOnly, 'en')).toBe('Saturday');
    expect(getSessionDisplayName(dayOnly, 'cs_cz')).toBe('Sobota');
  });

  it('falls back for a blank or whitespace-only name', () => {
    expect(getSessionDisplayName(session({name: ''}), 'en')).toBe(
      'Friday evening',
    );
    expect(getSessionDisplayName(session({name: '   '}), 'en')).toBe(
      'Friday evening',
    );
  });

  it('trims a stored name', () => {
    expect(getSessionDisplayName(session({name: '  Bar crawl  '}), 'en')).toBe(
      'Bar crawl',
    );
  });

  it('is empty without a session', () => {
    expect(getSessionDisplayName(undefined, 'en')).toBe('');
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
    expect(resolveSessionRename(session(), '  Pub quiz ', 'en')).toEqual({
      type: 'rename',
      name: 'Pub quiz',
    });
  });

  it('changes nothing when the field is left empty', () => {
    const named = session({name: 'Bar crawl'});
    expect(resolveSessionRename(named, '', 'en')).toEqual({type: 'unchanged'});
    expect(resolveSessionRename(named, '   ', 'en')).toEqual({
      type: 'unchanged',
    });
  });

  it('changes nothing when the name is left as it reads', () => {
    expect(
      resolveSessionRename(session({name: 'Bar crawl'}), 'Bar crawl', 'en'),
    ).toEqual({type: 'unchanged'});
    // An unnamed session opens on its generated default. Leaving that alone
    // must not store it.
    expect(resolveSessionRename(session(), 'Friday evening', 'en')).toEqual({
      type: 'unchanged',
    });
  });

  it('clears a stored name when the default is typed back over it', () => {
    expect(
      resolveSessionRename(
        session({name: 'Bar crawl'}),
        'Friday evening',
        'en',
      ),
    ).toEqual({type: 'rename', name: ''});
  });

  it('refuses a name the session-name rules reject', () => {
    expect(resolveSessionRename(session(), 'fuck this', 'en')).toEqual({
      type: 'invalid',
    });
  });
});
