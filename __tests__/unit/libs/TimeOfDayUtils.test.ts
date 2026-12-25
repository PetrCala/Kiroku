/**
 * Where a typed clock time lands: the choice of the day behind the session's
 * time fields and a drink's. `docs/timezones.md`, "The user corrects a time
 * across midnight".
 */
import {
  clampTimeField,
  getTimeLabel,
  placeDrinkTime,
  placeEndTime,
  placeStartTime,
} from '@libs/TimeOfDayUtils';
import CONST from '@src/CONST';
import type {DateString} from '@src/types/onyx/OnyxCommon';

const PRAGUE = 'Europe/Prague';
const HOUR = 60 * 60 * 1000;

/** An instant in Prague's summer, or in whatever `offset` says. */
const at = (local: string, offset = '+02:00') =>
  Date.parse(`${local.replace(' ', 'T')}${offset}`);

type SessionTimes = Parameters<typeof placeStartTime>[1];

const live = (start: number, end = start): SessionTimes => ({
  start_time: start,
  end_time: end,
  type: CONST.SESSION.TYPES.LIVE,
});
const entered = (start: number, end = start): SessionTimes => ({
  start_time: start,
  end_time: end,
  type: CONST.SESSION.TYPES.EDIT,
});

/** Long after every session here, so nothing is in the future. */
const LATER = at('2026-12-01 12:00', '+01:00');

const time = (hours: number, minutes = 0) => ({hours, minutes});

describe('clampTimeField', () => {
  it('keeps a value inside the field range', () => {
    expect(clampTimeField('9', 23)).toBe(9);
    expect(clampTimeField('23', 23)).toBe(23);
    expect(clampTimeField('99', 23)).toBe(23);
    expect(clampTimeField('59', 59)).toBe(59);
    expect(clampTimeField('60', 59)).toBe(59);
  });

  it('reads an empty or non-numeric field as zero rather than NaN', () => {
    // A NaN would make the whole timestamp invalid,
    // which the user would see as a session that jumped to 1970.
    expect(clampTimeField('', 23)).toBe(0);
    expect(clampTimeField('ab', 23)).toBe(0);
    expect(clampTimeField('-', 59)).toBe(0);
  });

  it('strips separators a keyboard may insert and keeps two digits', () => {
    expect(clampTimeField('1:5', 23)).toBe(15);
    expect(clampTimeField('0745', 23)).toBe(7);
  });
});

describe('placeStartTime', () => {
  const place = (
    typed: {hours: number; minutes: number},
    session: SessionTimes,
    now = LATER,
  ) => placeStartTime(typed, session, PRAGUE, now);

  it('moves a session logged live back over midnight', () => {
    const session = live(at('2026-07-05 00:10'), at('2026-07-05 03:00'));
    expect(place(time(23, 40), session)).toBe(at('2026-07-04 23:40'));
  });

  it('moves a session logged live forward over midnight', () => {
    const session = live(at('2026-07-04 23:50'), at('2026-07-05 03:00'));
    expect(place(time(0, 10), session)).toBe(at('2026-07-05 00:10'));
  });

  it('never puts it in the future', () => {
    const session = live(at('2026-07-04 23:50'));
    const now = at('2026-07-05 00:05');
    expect(place(time(0, 5), session, now)).toBe(at('2026-07-05 00:05'));
    expect(place(time(0, 10), session, now)).toBe(at('2026-07-04 00:10'));
  });

  it('keeps the day of a session entered afterwards', () => {
    const session = entered(at('2026-07-04 00:00'));
    expect(place(time(23, 40), session)).toBe(at('2026-07-04 23:40'));
    expect(place(time(0, 10), session)).toBe(at('2026-07-04 00:10'));
  });

  it('is what it was, seconds and all, when it reads as before', () => {
    const start = at('2026-07-04 20:15:37');
    expect(place(time(20, 15), live(start))).toBe(start);
    expect(place(time(20, 15), entered(start))).toBe(start);
  });

  it('goes by the start from before the edit, whatever was typed in between', () => {
    const session = live(at('2026-07-05 01:30'));
    // "02", on the way to "23"
    expect(place(time(2, 30), session)).toBe(at('2026-07-05 02:30'));
    expect(place(time(23, 30), session)).toBe(at('2026-07-04 23:30'));
  });

  it('holds on the nights the clocks change', () => {
    // Forward at 02:00 on 29 March, back at 03:00 on 25 October.
    const spring = live(at('2026-03-29 00:30', '+01:00'));
    expect(place(time(23, 30), spring)).toBe(at('2026-03-28 23:30', '+01:00'));
    expect(place(time(2, 30), spring)).toBe(at('2026-03-29 03:30'));

    const autumn = live(at('2026-10-25 23:30', '+01:00'));
    expect(place(time(0, 30), autumn)).toBe(at('2026-10-26 00:30', '+01:00'));

    // The second 02:10 of the night stays the second.
    const second = live(at('2026-10-25 02:10', '+01:00'));
    expect(place(time(2, 10), second)).toBe(second.start_time);
  });
});

describe('placeEndTime', () => {
  const place = (
    typed: {hours: number; minutes: number},
    start: number,
    session: SessionTimes,
    now = LATER,
  ) => placeEndTime(typed, start, session, PRAGUE, now);

  it('ends a night on the next day', () => {
    const start = at('2026-07-04 20:00');
    const session = live(start, at('2026-07-04 23:00'));
    expect(place(time(2), start, session)).toBe(at('2026-07-05 02:00'));
  });

  it('goes back to the same day', () => {
    const start = at('2026-07-04 20:00');
    const session = live(start, at('2026-07-05 02:00'));
    expect(place(time(23), start, session)).toBe(at('2026-07-04 23:00'));
  });

  it('is before the start, for the screen to refuse, when the next day is in the future', () => {
    const start = at('2026-07-04 20:00');
    const session = live(start, at('2026-07-04 21:00'));
    const now = at('2026-07-04 21:30');
    expect(place(time(2), start, session, now)).toBe(at('2026-07-04 02:00'));
    // Later today is up to the user, as it has always been.
    expect(place(time(23), start, session, now)).toBe(at('2026-07-04 23:00'));
  });

  it('follows the start over midnight with its clock time', () => {
    const session = live(at('2026-07-05 00:10'), at('2026-07-05 00:40'));
    const start = at('2026-07-04 23:40');
    expect(place(time(0, 40), start, session)).toBe(at('2026-07-05 00:40'));
    expect(place(time(23, 50), start, session)).toBe(at('2026-07-04 23:50'));
  });

  it('lets a session end in the minute it starts', () => {
    const start = at('2026-07-04 20:15:37');
    const session = live(start, at('2026-07-04 21:00'));
    expect(place(time(20, 15), start, session)).toBe(start);
  });

  it('is what it was when it reads as before', () => {
    const start = at('2026-07-04 20:00');
    const end = at('2026-07-05 02:15:37');
    expect(place(time(2, 15), start, live(start, end))).toBe(end);
  });

  it('ends a session somebody forgot to end on the night it began', () => {
    const start = at('2026-07-03 20:00');
    const session = live(start, at('2026-07-04 15:00'));
    expect(place(time(2), start, session)).toBe(at('2026-07-04 02:00'));
    expect(place(time(23), start, session)).toBe(at('2026-07-03 23:00'));
  });

  it('keeps a session of more than a day until its end is typed over', () => {
    const start = at('2026-07-03 20:00');
    const session = live(start, at('2026-07-05 02:00'));
    const earlierStart = at('2026-07-03 19:00');
    expect(place(time(2), earlierStart, session)).toBe(at('2026-07-05 02:00'));
    expect(place(time(3), start, session)).toBe(at('2026-07-04 03:00'));
  });

  it('gives a day entry its first real end', () => {
    const session = entered(at('2026-07-04 00:00'));
    const start = at('2026-07-04 20:00');
    expect(place(time(23), start, session)).toBe(at('2026-07-04 23:00'));
    expect(place(time(2), start, session)).toBe(at('2026-07-05 02:00'));
  });

  it('holds on the night the clocks go back', () => {
    const start = at('2026-10-24 20:00');
    const session = live(start, at('2026-10-24 23:00'));
    expect(place(time(4), start, session)).toBe(
      at('2026-10-25 04:00', '+01:00'),
    );
  });
});

describe('placeDrinkTime', () => {
  const night = [at('2026-07-04 20:00'), at('2026-07-05 02:00')] as const;

  it('goes inside the session, on whichever side of midnight', () => {
    const drink = at('2026-07-04 21:30');
    [live(...night), entered(...night)].forEach(session => {
      const place = (hours: number) =>
        placeDrinkTime(time(hours), drink, session, PRAGUE);
      expect(place(1)).toBe(at('2026-07-05 01:00'));
      expect(place(23)).toBe(at('2026-07-04 23:00'));
    });
  });

  it('comes back over midnight', () => {
    const drink = at('2026-07-05 01:00');
    expect(placeDrinkTime(time(23), drink, live(...night), PRAGUE)).toBe(
      at('2026-07-04 23:00'),
    );
  });

  it('stays near where it was in a session of more than a day', () => {
    const start = at('2026-07-03 20:00');
    const session = live(start, start + 50 * HOUR);
    const drink = at('2026-07-05 01:00');
    expect(placeDrinkTime(time(23), drink, session, PRAGUE)).toBe(
      at('2026-07-04 23:00'),
    );
  });

  it('goes near where it was, outside a session logged live', () => {
    const session = live(at('2026-07-05 00:10'), at('2026-07-05 03:00'));
    const drink = at('2026-07-05 00:15');
    // Drunk before the app was opened, and after it was put away
    expect(placeDrinkTime(time(23, 40), drink, session, PRAGUE)).toBe(
      at('2026-07-04 23:40'),
    );
    expect(placeDrinkTime(time(4), drink, session, PRAGUE)).toBe(
      at('2026-07-05 04:00'),
    );
  });

  it('goes near the session, outside one entered afterwards', () => {
    const session = entered(...night);
    // Stamped before the session was given its times
    const drink = at('2026-07-04 00:00');
    expect(placeDrinkTime(time(3), drink, session, PRAGUE)).toBe(
      at('2026-07-05 03:00'),
    );
    expect(placeDrinkTime(time(19), drink, session, PRAGUE)).toBe(
      at('2026-07-04 19:00'),
    );
  });

  it('keeps the day of a day entry', () => {
    const session = entered(at('2026-07-04 00:00'));
    [0, 1, 12, 23].forEach(hours => {
      expect(
        placeDrinkTime(time(hours, 30), session.start_time, session, PRAGUE),
      ).toBe(session.start_time + (hours + 0.5) * HOUR);
    });
  });

  it('is what it was when it reads as before', () => {
    const drink = at('2026-07-04 21:30:37');
    expect(placeDrinkTime(time(21, 30), drink, live(...night), PRAGUE)).toBe(
      drink,
    );
  });
});

describe('getTimeLabel', () => {
  const locale = {
    translate: (key: string) =>
      key === 'sessionTimesScreen.dayFormat' ? 'EEE, MMM d' : key,
    preferredLocale: CONST.LOCALES.EN,
  } as unknown as Parameters<typeof getTimeLabel>[4];

  it('names the day only when it is another one', () => {
    const label = (ts: number, timezone = PRAGUE) =>
      getTimeLabel('End', ts, timezone, '2026-07-04' as DateString, locale);
    expect(label(at('2026-07-04 23:59'))).toBe('End');
    expect(label(at('2026-07-05 02:00'))).toBe('End · Sun, Jul 5');
    // The same instant is still the 4th further west.
    expect(label(at('2026-07-05 02:00'), 'America/New_York')).toBe('End');
  });
});
