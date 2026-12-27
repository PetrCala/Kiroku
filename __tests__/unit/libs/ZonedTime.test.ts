/**
 * @jest-environment node
 *
 * The hard cases of `docs/timezones.md`, section 4, against instants written
 * out by hand, then every timezone in the app's list around each of its clock
 * changes against the engine's own `Intl`.
 */
import {cs} from 'date-fns/locale/cs';
import {isValidTimezone} from '@libs/TimezoneUtils';
import {
  formatDay,
  formatTime,
  getDay,
  getStartOfDay,
  getTimeOfDay,
  getUtcOffset,
  setDay,
  setTimeOfDay,
  shiftDay,
} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import TIMEZONES from '@src/TIMEZONES';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import dayCases from '../../fixtures/dayCases.json';

const PRAGUE = 'Europe/Prague';
const NEW_YORK = 'America/New_York';
const SANTIAGO = 'America/Santiago';
const HAVANA = 'America/Havana';
const CAIRO = 'Africa/Cairo';
const LORD_HOWE = 'Australia/Lord_Howe';
const CHATHAM = 'Pacific/Chatham';
const TROLL = 'Antarctica/Troll';
const KATHMANDU = 'Asia/Kathmandu';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const at = (iso: string) => Date.parse(iso);
const day = (text: string) => text as DateString;
/** So a wrong instant is printed as a time and not as thirteen digits. */
const iso = (ts: number) => new Date(ts).toISOString();

describe('an ordinary instant', () => {
  const NEW_YEAR = at('2026-12-31T23:30:15.250Z');

  it.each([
    ['Etc/UTC', 0, '2026-12-31', '23:30'],
    [PRAGUE, 1 * HOUR, '2027-01-01', '00:30'],
    [NEW_YORK, -5 * HOUR, '2026-12-31', '18:30'],
    [KATHMANDU, 5 * HOUR + 45 * MINUTE, '2027-01-01', '05:15'],
    ['Asia/Kolkata', 5 * HOUR + 30 * MINUTE, '2027-01-01', '05:00'],
    ['Pacific/Kiritimati', 14 * HOUR, '2027-01-01', '13:30'],
    ['Pacific/Pago_Pago', -11 * HOUR, '2026-12-31', '12:30'],
  ])('reads in %s', (timezone, offset, expectedDay, time) => {
    const [hours, minutes] = time.split(':').map(Number);
    expect(getUtcOffset(NEW_YEAR, timezone)).toBe(offset);
    expect(getDay(NEW_YEAR, timezone)).toBe(expectedDay);
    expect(getTimeOfDay(NEW_YEAR, timezone)).toEqual({hours, minutes});
    expect(formatTime(NEW_YEAR, timezone)).toBe(time);
  });

  it('starts the day in Kathmandu a quarter past the hour', () => {
    expect(iso(getStartOfDay(day('2026-12-25'), KATHMANDU))).toBe(
      '2026-12-24T18:15:00.000Z',
    );
  });

  it('sets another clock time on the same day and clears the seconds', () => {
    expect(iso(setTimeOfDay(NEW_YEAR, PRAGUE, 21, 5))).toBe(
      '2027-01-01T20:05:00.000Z',
    );
    expect(iso(setTimeOfDay(NEW_YEAR, KATHMANDU, 0, 0))).toBe(
      '2026-12-31T18:15:00.000Z',
    );
  });

  it('reads instants before 1970', () => {
    const ts = at('1969-12-31T22:59:59.999Z');
    expect(getDay(ts, PRAGUE)).toBe('1969-12-31');
    expect(formatTime(ts, PRAGUE)).toBe('23:59');
    expect(getDay(ts + 1, PRAGUE)).toBe('1970-01-01');
  });
});

describe('the instant the clocks change', () => {
  it.each([
    // timezone, instant, offset before and after in hours, clock before and after
    [PRAGUE, '2026-03-29T01:00:00Z', 1, 2, '01:59', '03:00'],
    [PRAGUE, '2026-10-25T01:00:00Z', 2, 1, '02:59', '02:00'],
    [NEW_YORK, '2026-03-08T07:00:00Z', -5, -4, '01:59', '03:00'],
    [NEW_YORK, '2026-11-01T06:00:00Z', -4, -5, '01:59', '01:00'],
    [SANTIAGO, '2025-09-07T04:00:00Z', -4, -3, '23:59', '01:00'],
    [SANTIAGO, '2025-04-06T03:00:00Z', -3, -4, '23:59', '23:00'],
    [HAVANA, '2025-03-09T05:00:00Z', -5, -4, '23:59', '01:00'],
    [HAVANA, '2025-11-02T05:00:00Z', -4, -5, '00:59', '00:00'],
    [CAIRO, '2025-04-24T22:00:00Z', 2, 3, '23:59', '01:00'],
    [CAIRO, '2025-10-30T21:00:00Z', 3, 2, '23:59', '23:00'],
    [LORD_HOWE, '2025-10-04T15:30:00Z', 10.5, 11, '01:59', '02:30'],
    [LORD_HOWE, '2025-04-05T15:00:00Z', 11, 10.5, '01:59', '01:30'],
  ])(
    'is exact to the millisecond in %s at %s',
    (timezone, change, before, after, timeBefore, timeAfter) => {
      const ts = at(change);
      expect(getUtcOffset(ts - 1, timezone)).toBe(before * HOUR);
      expect(getUtcOffset(ts, timezone)).toBe(after * HOUR);
      expect(getUtcOffset(ts + 1, timezone)).toBe(after * HOUR);
      expect(formatTime(ts - 1, timezone)).toBe(timeBefore);
      expect(formatTime(ts, timezone)).toBe(timeAfter);
    },
  );
});

describe('a clock time that does not exist', () => {
  it.each([
    // On that day, the time asked for, the instant and what the clock shows then
    [
      PRAGUE,
      '2026-03-29T12:00:00Z',
      2,
      30,
      '2026-03-29T01:30:00.000Z',
      '03:30',
    ],
    [PRAGUE, '2026-03-29T12:00:00Z', 2, 0, '2026-03-29T01:00:00.000Z', '03:00'],
    [PRAGUE, '2026-03-29T12:00:00Z', 3, 0, '2026-03-29T01:00:00.000Z', '03:00'],
    [
      PRAGUE,
      '2026-03-29T12:00:00Z',
      1,
      59,
      '2026-03-29T00:59:00.000Z',
      '01:59',
    ],
    [
      NEW_YORK,
      '2026-03-08T12:00:00Z',
      2,
      30,
      '2026-03-08T07:30:00.000Z',
      '03:30',
    ],
    [
      SANTIAGO,
      '2025-09-07T12:00:00Z',
      0,
      30,
      '2025-09-07T04:30:00.000Z',
      '01:30',
    ],
    [
      HAVANA,
      '2025-03-09T12:00:00Z',
      0,
      30,
      '2025-03-09T05:30:00.000Z',
      '01:30',
    ],
    [CAIRO, '2025-04-25T12:00:00Z', 0, 30, '2025-04-24T22:30:00.000Z', '01:30'],
    [
      LORD_HOWE,
      '2025-10-05T01:00:00Z',
      2,
      15,
      '2025-10-04T15:45:00.000Z',
      '02:45',
    ],
  ])(
    'moves forward by the gap in %s',
    (timezone, sameDay, hours, minutes, expected, shown) => {
      const ts = setTimeOfDay(at(sameDay), timezone, hours, minutes);
      expect(iso(ts)).toBe(expected);
      expect(formatTime(ts, timezone)).toBe(shown);
      expect(getDay(ts, timezone)).toBe(getDay(at(sameDay), timezone));
    },
  );
});

describe('a clock time that happens twice', () => {
  it.each([
    [PRAGUE, '2026-10-25T12:00:00Z', 2, 30, '2026-10-25T00:30:00.000Z'],
    [PRAGUE, '2026-10-25T12:00:00Z', 2, 0, '2026-10-25T00:00:00.000Z'],
    [PRAGUE, '2026-10-25T12:00:00Z', 3, 0, '2026-10-25T02:00:00.000Z'],
    [NEW_YORK, '2026-11-01T12:00:00Z', 1, 30, '2026-11-01T05:30:00.000Z'],
    [SANTIAGO, '2025-04-05T12:00:00Z', 23, 30, '2025-04-06T02:30:00.000Z'],
    [HAVANA, '2025-11-02T12:00:00Z', 0, 30, '2025-11-02T04:30:00.000Z'],
    [CAIRO, '2025-10-30T12:00:00Z', 23, 30, '2025-10-30T20:30:00.000Z'],
    [LORD_HOWE, '2025-04-06T01:00:00Z', 1, 45, '2025-04-05T14:45:00.000Z'],
  ])(
    'is the first one in %s',
    (timezone, sameDay, hours, minutes, expected) => {
      expect(iso(setTimeOfDay(at(sameDay), timezone, hours, minutes))).toBe(
        expected,
      );
    },
  );
});

describe('getStartOfDay', () => {
  it.each([
    [PRAGUE, '2026-12-25', '2026-12-24T23:00:00.000Z'],
    [PRAGUE, '2026-03-29', '2026-03-28T23:00:00.000Z'],
    [PRAGUE, '2026-03-30', '2026-03-29T22:00:00.000Z'],
    // No midnight: the day starts at 01:00.
    [SANTIAGO, '2025-09-07', '2025-09-07T04:00:00.000Z'],
    [HAVANA, '2025-03-09', '2025-03-09T05:00:00.000Z'],
    [CAIRO, '2025-04-25', '2025-04-24T22:00:00.000Z'],
    // 23:00 comes twice on the evening before.
    [SANTIAGO, '2025-04-06', '2025-04-06T04:00:00.000Z'],
    [CAIRO, '2025-10-31', '2025-10-30T22:00:00.000Z'],
    // 00:00 comes twice.
    [HAVANA, '2025-11-02', '2025-11-02T04:00:00.000Z'],
  ])('in %s on %s', (timezone, date, expected) => {
    expect(iso(getStartOfDay(day(date), timezone))).toBe(expected);
  });
});

describe('setDay', () => {
  it('keeps the clock time to the millisecond across a clock change', () => {
    const ts = at('2026-03-29T22:15:12.345Z'); // 30 March 00:15 in Prague
    expect(iso(setDay(ts, PRAGUE, day('2026-03-28')))).toBe(
      '2026-03-27T23:15:12.345Z',
    );
    expect(iso(setDay(ts, PRAGUE, day('2026-12-25')))).toBe(
      '2026-12-24T23:15:12.345Z',
    );
  });

  it('moves into a gap forward and takes the first of two', () => {
    const ts = at('2026-06-10T00:30:00Z'); // 02:30 in Prague
    expect(iso(setDay(ts, PRAGUE, day('2026-03-29')))).toBe(
      '2026-03-29T01:30:00.000Z',
    );
    expect(iso(setDay(ts, PRAGUE, day('2026-10-25')))).toBe(
      '2026-10-25T00:30:00.000Z',
    );
  });

  it('leaves an instant alone that is on that day already', () => {
    const secondTime = at('2026-10-25T01:30:00Z'); // the second 02:30 in Prague
    expect(setDay(secondTime, PRAGUE, day('2026-10-25'))).toBe(secondTime);
  });

  it('puts 00:30 at 01:30 on a day without a midnight', () => {
    const ts = at('2025-06-10T04:30:00Z'); // 00:30 in Santiago
    const moved = setDay(ts, SANTIAGO, day('2025-09-07'));
    expect(iso(moved)).toBe('2025-09-07T04:30:00.000Z');
    expect(getDay(moved, SANTIAGO)).toBe('2025-09-07');
  });
});

describe('formatDay', () => {
  it('writes a day by its pattern', () => {
    expect(formatDay(day('2026-12-25'), 'EEEE, d MMMM yyyy')).toBe(
      'Friday, 25 December 2026',
    );
    expect(formatDay(day('2026-12-25'), 'd. MMMM yyyy', cs)).toBe(
      '25. prosince 2026',
    );
  });

  it('writes the days the clocks change at midnight', () => {
    ['2025-09-07', '2025-04-06', '2025-03-09', '2025-04-25'].forEach(date =>
      expect(formatDay(day(date), 'yyyy-MM-dd')).toBe(date),
    );
  });
});

describe('bad input', () => {
  it.each(['Not/AZone', '', '   ', 'constructor', '+25:00'])(
    'reads %p as UTC',
    timezone => {
      const ts = at('2026-12-25T10:00:00Z');
      expect(getUtcOffset(ts, timezone)).toBe(0);
      expect(getDay(ts, timezone)).toBe('2026-12-25');
      expect(formatTime(ts, timezone)).toBe('10:00');
      expect(getStartOfDay(day('2026-12-25'), timezone)).toBe(
        at('2026-12-25T00:00:00Z'),
      );
    },
  );

  it.each([NaN, Infinity, -Infinity, 8.64e15, 1e300])(
    'does not throw for the instant %p',
    ts => {
      expect(getUtcOffset(ts, PRAGUE)).toBeNaN();
      expect(getDay(ts, PRAGUE)).toBe('');
      expect(formatTime(ts, PRAGUE)).toBe('');
      expect(getTimeOfDay(ts, PRAGUE)).toEqual({hours: NaN, minutes: NaN});
      expect(setTimeOfDay(ts, PRAGUE, 1, 0)).toBeNaN();
      expect(setDay(ts, PRAGUE, day('2026-12-25'))).toBeNaN();
    },
  );

  it('does not throw for a day that is not one', () => {
    expect(formatDay(day(''), 'd MMMM')).toBe('');
    expect(formatDay(day('soon'), 'd MMMM')).toBe('');
    expect(getStartOfDay(day('soon'), PRAGUE)).toBeNaN();
  });
});

describe('what an offset costs', () => {
  it('asks the engine a few times per month and then never again', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    try {
      const october = at('2026-10-01T00:00:00Z');
      // Nothing else in this file reads Vienna before this.
      getUtcOffset(october, 'Europe/Vienna');
      // The try-out of the name, both ends of the month, and a search over
      // its 44,640 minutes.
      expect(spy.mock.calls.length).toBeLessThanOrEqual(1 + 2 + 16);

      spy.mockClear();
      for (let ts = october; ts < october + 31 * DAY; ts += 7 * MINUTE) {
        getUtcOffset(ts, 'Europe/Vienna');
      }
      expect(spy).not.toHaveBeenCalled();

      // The next month shares an end with this one, and has no change.
      getUtcOffset(at('2026-11-15T00:00:00Z'), 'Europe/Vienna');
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('an engine that writes the hour its own way', () => {
  const RealDateTimeFormat = Intl.DateTimeFormat;
  const midnight = at('2026-12-24T23:00:00Z');
  const evening = at('2026-12-25T20:05:00Z');

  /** The real engine, with its parts rewritten on the way out. */
  function installEngine(
    rewrite: (part: Intl.DateTimeFormatPart) => Intl.DateTimeFormatPart[],
  ) {
    Intl.DateTimeFormat = function DateTimeFormat(
      locales?: string,
      options?: Intl.DateTimeFormatOptions,
    ) {
      const formatter = new RealDateTimeFormat(locales, options);
      return {
        formatToParts: (ts: number) =>
          formatter.formatToParts(ts).flatMap(rewrite),
      };
    } as unknown as typeof Intl.DateTimeFormat;
  }

  afterEach(() => {
    Intl.DateTimeFormat = RealDateTimeFormat;
  });

  // Each test takes a timezone nothing else in this file reads, because the
  // module keeps its formatters.
  it('takes midnight as 24', () => {
    installEngine(part =>
      part.type === 'hour' && Number(part.value) === 0
        ? [{...part, value: '24'}]
        : [part],
    );
    // On UTC in winter, so every month there starts at midnight.
    const ts = at('2026-12-25T00:00:00Z');
    expect(getUtcOffset(ts, 'Europe/Guernsey')).toBe(0);
    expect(getDay(ts, 'Europe/Guernsey')).toBe('2026-12-25');
    expect(formatTime(ts, 'Europe/Guernsey')).toBe('00:00');
  });

  it('takes a 12-hour clock', () => {
    installEngine(part => {
      if (part.type !== 'hour') {
        return [part];
      }
      const hour = Number(part.value);
      return [
        {...part, value: String(hour % 12 || 12)},
        {type: 'dayPeriod', value: hour < 12 ? 'AM' : 'PM'},
      ];
    });
    expect(formatTime(midnight, 'Europe/Ljubljana')).toBe('00:00');
    expect(formatTime(midnight + 12 * HOUR, 'Europe/Ljubljana')).toBe('12:00');
    expect(formatTime(evening, 'Europe/Ljubljana')).toBe('21:05');
    // In New York it's the afternoon when a UTC month starts.
    expect(formatTime(evening, 'America/Toronto')).toBe('15:05');
  });
});

describe('a day that starts at another hour than midnight', () => {
  it.each([
    // timezone, instant, day start hour, day, what the clock shows
    [PRAGUE, '2026-12-26T04:59:59.999Z', 6, '2026-12-25', '05:59'],
    [PRAGUE, '2026-12-26T05:00:00Z', 6, '2026-12-26', '06:00'],
    [PRAGUE, '2026-12-26T00:30:00Z', 6, '2026-12-25', '01:30'],
    [PRAGUE, '2026-12-26T00:30:00Z', 1, '2026-12-26', '01:30'],
    [PRAGUE, '2026-12-26T10:59:00Z', 12, '2026-12-25', '11:59'],
    [PRAGUE, '2026-12-26T11:00:00Z', 12, '2026-12-26', '12:00'],
    // The end of a month and of a year
    [PRAGUE, '2026-07-31T23:30:00Z', 6, '2026-07-31', '01:30'],
    [PRAGUE, '2027-01-01T00:30:00Z', 6, '2026-12-31', '01:30'],
    [KATHMANDU, '2026-12-26T00:14:00Z', 6, '2026-12-25', '05:59'],
    [KATHMANDU, '2026-12-26T00:15:00Z', 6, '2026-12-26', '06:00'],
    // Two clock changes: 06:00 comes five and seven hours after midnight
    [PRAGUE, '2026-03-29T03:59:00Z', 6, '2026-03-28', '05:59'],
    [PRAGUE, '2026-03-29T04:00:00Z', 6, '2026-03-29', '06:00'],
    [PRAGUE, '2026-10-25T04:59:00Z', 6, '2026-10-24', '05:59'],
    [PRAGUE, '2026-10-25T05:00:00Z', 6, '2026-10-25', '06:00'],
    [NEW_YORK, '2026-03-08T09:59:00Z', 6, '2026-03-07', '05:59'],
    [NEW_YORK, '2026-03-08T10:00:00Z', 6, '2026-03-08', '06:00'],
    [NEW_YORK, '2026-11-01T10:59:00Z', 6, '2026-10-31', '05:59'],
    [NEW_YORK, '2026-11-01T11:00:00Z', 6, '2026-11-01', '06:00'],
  ])(
    'in %s at %s with %i is on %s',
    (timezone, instant, hour, expected, shown) => {
      const ts = at(instant);
      expect(formatTime(ts, timezone)).toBe(shown);
      expect(getDay(ts, timezone, hour)).toBe(expected);
    },
  );

  // kiroku-api tests its own day function with the same table, so a rule that
  // changes on one side only fails on the other. Keep the two files the same.
  it.each(dayCases)(
    'agrees with the server: $note, $timezone at $at with $hour',
    ({at: instant, timezone, hour, day: expected}) => {
      expect(getDay(at(instant), timezone, hour)).toBe(expected);
    },
  );

  it.each([
    [PRAGUE, '2026-12-26', 6, '2026-12-26T05:00:00.000Z'],
    [NEW_YORK, '2026-12-26', 4, '2026-12-26T09:00:00.000Z'],
    // 02:00 is skipped, so it starts at 03:00.
    [PRAGUE, '2026-03-29', 2, '2026-03-29T01:00:00.000Z'],
    // 02:45 to 03:45 is skipped, and 03:00 with it. It starts at 03:45.
    [CHATHAM, '2026-09-27', 3, '2026-09-26T14:00:00.000Z'],
    // 01:00 to 03:00 is skipped.
    [TROLL, '2026-03-29', 2, '2026-03-29T01:00:00.000Z'],
    // 02:00 comes twice, and the first one starts the day.
    [PRAGUE, '2026-10-25', 2, '2026-10-25T00:00:00.000Z'],
  ])('starts in %s on %s with %i at %s', (timezone, date, hour, expected) => {
    expect(iso(getStartOfDay(day(date), timezone, hour))).toBe(expected);
  });

  it('stays on the new day while the clock shows the hour a second time', () => {
    // 03:00 comes in Chatham, 45 minutes later the clock is back at 02:45.
    const start = getStartOfDay(day('2026-04-05'), CHATHAM, 3);
    const again = start + 50 * MINUTE;
    expect(formatTime(again, CHATHAM)).toBe('02:50');
    expect(getDay(start - 1, CHATHAM, 3)).toBe('2026-04-04');
    expect(getDay(start, CHATHAM, 3)).toBe('2026-04-05');
    expect(getDay(again, CHATHAM, 3)).toBe('2026-04-05');
  });

  it('has no day and no start without an instant and a day', () => {
    expect(getDay(NaN, PRAGUE, 6)).toBe('');
    expect(getStartOfDay(day('soon'), PRAGUE, 6)).toBeNaN();
  });

  it('counts days across a month, a year and a leap day', () => {
    expect(shiftDay(day('2026-12-31'), 1)).toBe('2027-01-01');
    expect(shiftDay(day('2026-03-01'), -1)).toBe('2026-02-28');
    expect(shiftDay(day('2028-02-28'), 2)).toBe('2028-03-01');
    expect(shiftDay(day('2026-10-25'), 0)).toBe('2026-10-25');
  });
});

describe('every timezone in the list, 2020 to 2028', () => {
  const FROM = Date.UTC(2020, 0, 1);
  const TO = Date.UTC(2029, 0, 1);

  /** The engine's own answer, with nothing kept and nothing worked out. */
  function createReader(timeZone: string) {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    return (ts: number) => {
      const fields: Record<string, number> = {};
      formatter.formatToParts(ts).forEach(part => {
        fields[part.type] = Number(part.value);
      });
      const {year, month, day: date, hour, minute, second} = fields;
      const wallClock = Date.UTC(year, month - 1, date, hour, minute, second);
      return {
        offset: wallClock - Math.floor(ts / 1000) * 1000,
        day: new Date(wallClock).toISOString().slice(0, 10),
      };
    };
  }

  /** Every clock change, found week by week and then to the millisecond. */
  function findChanges(read: ReturnType<typeof createReader>): number[] {
    const changes: number[] = [];
    let offset = read(FROM).offset;
    for (let ts = FROM + 7 * DAY; ts <= TO; ts += 7 * DAY) {
      const next = read(ts).offset;
      if (next !== offset) {
        let before = ts - 7 * DAY;
        let after = ts;
        while (after - before > 1) {
          const middle = Math.floor((before + after) / 2);
          if (read(middle).offset === offset) {
            before = middle;
          } else {
            after = middle;
          }
        }
        changes.push(after);
        offset = next;
      }
    }
    return changes;
  }

  const zones = TIMEZONES.filter(isValidTimezone).map(timezone => {
    const read = createReader(timezone);
    return {timezone, read, changes: findChanges(read)};
  });

  it('has clock changes to look at', () => {
    const changes = zones.flatMap(zone => zone.changes);
    expect(changes.length).toBeGreaterThan(2000);
  });

  it('has the offset of `Intl` just before, at and after each change', () => {
    const wrong = zones.flatMap(({timezone, read, changes}) =>
      changes
        .flatMap(change => [change - 1, change, change + 1])
        .filter(ts => getUtcOffset(ts, timezone) !== read(ts).offset)
        .map(ts => `${timezone} ${iso(ts)}`),
    );
    expect(wrong).toEqual([]);
  });

  it('has the offset of `Intl` in the middle of every month', () => {
    const wrong = zones.flatMap(({timezone, read}) => {
      const months = Array.from({length: 108}, (_, month) =>
        Date.UTC(2020, month, 15, 12),
      );
      return months
        .filter(ts => getUtcOffset(ts, timezone) !== read(ts).offset)
        .map(ts => `${timezone} ${iso(ts)}`);
    });
    expect(wrong).toEqual([]);
  });

  it('starts a day at the first instant that is on it', () => {
    const wrong = zones.flatMap(({timezone, read, changes}) =>
      changes
        .flatMap(change => [change - DAY, change - 1, change, change + DAY])
        .map(ts => read(ts).day)
        .filter(date => {
          const start = getStartOfDay(day(date), timezone);
          // Clocks going back can show the end of the day before once more, so
          // look back further than one millisecond.
          const earlier = Array.from({length: 13}, (_, i) =>
            i === 0 ? start - 1 : start - i * 15 * MINUTE,
          );
          return (
            getDay(start, timezone) !== date ||
            read(start).day !== date ||
            earlier.some(ts => read(ts).day >= date)
          );
        })
        .map(date => `${timezone} ${date}`),
    );
    expect(wrong).toEqual([]);
  });

  // An hour at a time: together they take longer than one test may.
  it.each(CONST.DAY_BOUNDARY.HOURS.map(hour => [hour]))(
    'puts every instant between the start of its day and of the next, with %i',
    hour => {
      const from = Date.UTC(2026, 0, 1);
      const to = Date.UTC(2027, 0, 1);
      const wrong: string[] = [];
      zones.forEach(({timezone, changes}) => {
        const nearby = changes
          .filter(change => change >= from && change < to)
          .flatMap(change =>
            Array.from({length: 4 * 32 + 1}, (_, quarter) => {
              const ts = change + (quarter - 4 * 16) * 15 * MINUTE;
              return [ts - 1, ts];
            }).flat(),
          );
        let dayBefore = '';
        nearby.forEach((ts, index) => {
          const date = getDay(ts, timezone, hour);
          const isInside =
            getStartOfDay(date, timezone, hour) <= ts &&
            ts < getStartOfDay(shiftDay(date, 1), timezone, hour);
          // The next change starts over: it's months later, never earlier.
          const isInOrder = index === 0 || date >= dayBefore;
          if (!isInside || !isInOrder) {
            wrong.push(`${timezone} ${iso(ts)}`);
          }
          dayBefore = date;
        });
      });
      expect(wrong).toEqual([]);
    },
  );
});
