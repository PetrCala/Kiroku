/** Which day a session is on, and where it starts when it's moved to another (docs/day-boundary.md). */
import {
  getDayOfSession,
  getLastDayToMoveTo,
  getStartOnDay,
} from '@libs/SessionDay';
import type {DatedSession} from '@libs/SessionDay';
import {formatTime, getDay} from '@libs/ZonedTime';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

const PRAGUE = 'Europe/Prague';
const NEW_YORK = 'America/New_York';
const KATHMANDU = 'Asia/Kathmandu';
const CHATHAM = 'Pacific/Chatham';
const NUUK = 'America/Nuuk';

const MINUTE = 60_000;

const day = (text: string) => text as DateString;

const live = (start: string): DatedSession => ({
  start_time: Date.parse(start),
  type: 'live',
});
const entry = (start: string): DatedSession => ({
  start_time: Date.parse(start),
  type: 'edit',
});

describe('getDayOfSession', () => {
  it.each<[string, string, DayStartHour, string]>([
    // timezone, start, day start hour, day
    [PRAGUE, '2026-12-26T04:59:59.999Z', 6, '2026-12-25'],
    [PRAGUE, '2026-12-26T05:00:00Z', 6, '2026-12-26'],
    [PRAGUE, '2026-12-26T04:59:59.999Z', 0, '2026-12-26'],
    [PRAGUE, '2026-12-25T22:59:59.999Z', 0, '2026-12-25'],
    [PRAGUE, '2026-12-26T02:59:00Z', 4, '2026-12-25'],
    [PRAGUE, '2026-12-26T03:00:00Z', 4, '2026-12-26'],
    [PRAGUE, '2026-12-26T10:59:00Z', 12, '2026-12-25'],
    [PRAGUE, '2026-12-26T11:00:00Z', 12, '2026-12-26'],
    // The end of a month, of a February and of a year
    [PRAGUE, '2026-10-31T23:30:00Z', 6, '2026-10-31'],
    [PRAGUE, '2026-03-01T00:30:00Z', 6, '2026-02-28'],
    [PRAGUE, '2027-01-01T00:30:00Z', 6, '2026-12-31'],
    // One instant, and the clock where it took place
    [NEW_YORK, '2026-12-26T05:30:00Z', 6, '2026-12-25'],
    [PRAGUE, '2026-12-26T05:30:00Z', 6, '2026-12-26'],
    [KATHMANDU, '2026-12-26T00:14:00Z', 6, '2026-12-25'],
    [KATHMANDU, '2026-12-26T00:15:00Z', 6, '2026-12-26'],
    // The clocks go forward: 06:00 comes five hours after midnight
    [PRAGUE, '2026-03-29T03:59:00Z', 6, '2026-03-28'],
    [PRAGUE, '2026-03-29T04:00:00Z', 6, '2026-03-29'],
    [NEW_YORK, '2026-03-08T07:59:00Z', 4, '2026-03-07'],
    [NEW_YORK, '2026-03-08T08:00:00Z', 4, '2026-03-08'],
    // And back: seven hours after it
    [PRAGUE, '2026-10-25T04:59:00Z', 6, '2026-10-24'],
    [PRAGUE, '2026-10-25T05:00:00Z', 6, '2026-10-25'],
    [NEW_YORK, '2026-11-01T08:59:00Z', 4, '2026-10-31'],
    [NEW_YORK, '2026-11-01T09:00:00Z', 4, '2026-11-01'],
  ])(
    'puts a live one in %s from %s, with %i, on %s',
    (timezone, start, hour, expected) => {
      expect(getDayOfSession(live(start), timezone, hour)).toBe(expected);
    },
  );

  it.each<DayStartHour>([0, 4, 6, 12])(
    'leaves one entered afterwards on its date with %i',
    hour => {
      // 00:00, 00:05 and 01:30 on the 26th, the last two given by hand
      ['23:00', '23:05', '00:30'].forEach(time => {
        const date = time.startsWith('23') ? '2026-12-25' : '2026-12-26';
        const start = `${date}T${time}:00Z`;
        expect(getDayOfSession(entry(start), PRAGUE, hour)).toBe('2026-12-26');
        // An old one that doesn't say what it is
        expect(
          getDayOfSession({start_time: Date.parse(start)}, PRAGUE, hour),
        ).toBe('2026-12-26');
      });
    },
  );

  it('counts a running session as live, whatever else it says', () => {
    const running = {...entry('2026-12-26T00:30:00Z'), ongoing: true};
    expect(getDayOfSession(running, PRAGUE, 6)).toBe('2026-12-25');
  });

  it('goes by the start alone, however long the session runs', () => {
    const long = {
      ...live('2026-12-26T04:30:00Z'),
      end_time: Date.parse('2026-12-27T20:00:00Z'),
    };
    expect(getDayOfSession(long, PRAGUE, 6)).toBe('2026-12-25');
  });

  it('has no day without a start, and reads one stored as text', () => {
    const none = {type: 'live'} as DatedSession;
    expect(getDayOfSession(none, PRAGUE, 6)).toBe('');
    const text = {
      type: 'live',
      start_time: String(Date.parse('2026-12-26T00:30:00Z')),
    } as unknown as DatedSession;
    expect(getDayOfSession(text, PRAGUE, 6)).toBe('2026-12-25');
  });
});

describe('getStartOnDay', () => {
  const move = (
    session: DatedSession,
    to: string,
    hour: DayStartHour,
    timezone = PRAGUE,
  ) => new Date(getStartOnDay(session, timezone, day(to), hour)).toISOString();

  // 01:30 in the night from Friday 25 to Saturday 26 December
  const afterMidnight = live('2026-12-26T00:30:00Z');

  it('starts after midnight what came after midnight', () => {
    // Moved to Thursday the 24th: 01:30 on the 25th
    expect(move(afterMidnight, '2026-12-24', 6)).toBe(
      '2026-12-25T00:30:00.000Z',
    );
    // With midnight, and with an hour it's past, on the picked date itself
    expect(move(afterMidnight, '2026-12-24', 0)).toBe(
      '2026-12-24T00:30:00.000Z',
    );
    expect(move(afterMidnight, '2026-12-24', 1)).toBe(
      '2026-12-24T00:30:00.000Z',
    );
  });

  it('starts an evening on the picked date', () => {
    const evening = live('2026-12-25T19:00:00Z');
    expect(move(evening, '2026-12-23', 6)).toBe('2026-12-23T19:00:00.000Z');
  });

  it('puts one entered afterwards on the picked date, whatever its time', () => {
    const timed = entry('2026-12-26T00:30:00Z');
    expect(move(timed, '2026-12-24', 6)).toBe('2026-12-24T00:30:00.000Z');
  });

  it('leaves alone what is on that day already', () => {
    expect(move(afterMidnight, '2026-12-25', 6)).toBe(
      '2026-12-26T00:30:00.000Z',
    );
  });

  it('stays on the picked day on the night the clocks go forward', () => {
    // 02:30 is skipped on Sunday 29 March and becomes 03:30, which is past a
    // day start at 3. So it's the last minute before the clocks jump.
    const late = live('2026-12-26T01:30:00Z');
    expect(move(late, '2026-03-28', 3)).toBe('2026-03-29T00:59:00.000Z');
    // Before a day start at 6 it fits.
    expect(move(late, '2026-03-28', 6)).toBe('2026-03-29T01:30:00.000Z');
  });

  it('gives way to a skipped time on midnight, as it always did', () => {
    // Nuuk's clocks jump over the last hour of Saturday 28 March, so 23:30
    // becomes 00:30 on Sunday.
    const late = live('2026-06-11T00:30:00Z');
    const lateEntry = entry('2026-06-11T00:30:00Z');
    const sunday = '2026-03-29T01:30:00.000Z';
    expect(move(late, '2026-03-28', 0, NUUK)).toBe(sunday);
    expect(move(lateEntry, '2026-03-28', 0, NUUK)).toBe(sunday);
    // An entry goes by midnight for everybody.
    expect(move(lateEntry, '2026-03-28', 6, NUUK)).toBe(sunday);
    // And 00:30 is still Saturday when the day starts at 6.
    expect(move(late, '2026-03-28', 6, NUUK)).toBe(sunday);
  });

  it.each([PRAGUE, NEW_YORK, CHATHAM])(
    'lands on the picked day in %s, at any time and hour, all year',
    timezone => {
      const starts = Array.from({length: 48}, (_, index) =>
        live(
          new Date(Date.UTC(2026, 5, 10) + index * 30 * MINUTE).toISOString(),
        ),
      );
      const days = Array.from({length: 366}, (_, index) =>
        new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
      );
      const wrong: string[] = [];
      ([0, 2, 3, 4, 6, 12] as const).forEach(hour =>
        starts.forEach(session =>
          days.forEach(to => {
            const moved = getStartOnDay(session, timezone, day(to), hour);
            const on = getDayOfSession(
              {...session, start_time: moved},
              timezone,
              hour,
            );
            if (on !== to) {
              wrong.push(`${formatTime(moved, timezone)} with ${hour}: ${on}`);
            }
          }),
        ),
      );
      expect(wrong).toEqual([]);
    },
  );

  it('keeps the clock time, except for one that is skipped', () => {
    const days = Array.from({length: 366}, (_, index) =>
      new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    );
    const moved = days
      .map(to => getStartOnDay(afterMidnight, NEW_YORK, day(to), 6))
      .filter(start => formatTime(start, NEW_YORK) !== '19:30');
    expect(moved).toEqual([]);
    const late = live('2026-12-26T07:30:00Z');
    const skipped = days
      .map(to => getStartOnDay(late, NEW_YORK, day(to), 6))
      .filter(start => formatTime(start, NEW_YORK) !== '02:30')
      .map(
        start => `${getDay(start, NEW_YORK)} ${formatTime(start, NEW_YORK)}`,
      );
    expect(skipped).toEqual(['2026-03-08 03:30']);
  });
});

describe('getLastDayToMoveTo', () => {
  const lastDay = (session: DatedSession, now: string, hour: DayStartHour) =>
    getLastDayToMoveTo(session, PRAGUE, Date.parse(now), hour);

  // 01:30, 03:00 and 23:00 in earlier nights
  const early = live('2026-12-19T00:30:00Z');
  const later = live('2026-12-19T02:00:00Z');
  const evening = live('2026-12-18T22:00:00Z');

  it.each<[string, DatedSession, string, string]>([
    // Saturday 26 December, 10:00: 01:30 on Saturday's day is on Sunday's date
    ['01:30 at 10:00', early, '2026-12-26T09:00:00Z', '2026-12-25'],
    // 02:00 that night, which is Friday, when 01:30 has passed and 03:00 hasn't
    ['01:30 at 02:00', early, '2026-12-26T01:00:00Z', '2026-12-25'],
    ['01:30 at 01:30', early, '2026-12-26T00:30:00Z', '2026-12-25'],
    ['01:30 at 01:29', early, '2026-12-26T00:29:00Z', '2026-12-24'],
    ['03:00 at 02:00', later, '2026-12-26T01:00:00Z', '2026-12-24'],
    // One that starts after the hour can go to today before its time has come.
    ['23:00 at 10:00', evening, '2026-12-26T09:00:00Z', '2026-12-26'],
    ['23:00 at 02:00', evening, '2026-12-26T01:00:00Z', '2026-12-25'],
  ])('with 6, for one from %s', (_, session, now, expected) => {
    expect(lastDay(session, now, 6)).toBe(expected);
  });

  it('is today on midnight, whatever the time', () => {
    [early, later, evening].forEach(session => {
      expect(lastDay(session, '2026-12-26T09:00:00Z', 0)).toBe('2026-12-26');
      expect(lastDay(session, '2026-12-25T23:01:00Z', 0)).toBe('2026-12-26');
    });
  });

  it('is today for one entered afterwards', () => {
    const timed = entry('2026-12-19T00:30:00Z');
    expect(lastDay(timed, '2026-12-26T09:00:00Z', 6)).toBe('2026-12-26');
  });

  it("is today for one that's on today", () => {
    // Started at 01:30 this night, and it's 02:00
    const tonight = live('2026-12-26T00:30:00Z');
    expect(lastDay(tonight, '2026-12-26T01:00:00Z', 6)).toBe('2026-12-25');
  });
});
