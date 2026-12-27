import {groupSessionsByMonth} from '@components/SessionsCalendar/deriveCalendarMonth';
import {sessionDay, toDayKey} from '@libs/Statistics/ledger';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {makeSession} from '../../../../utils/ledgerSessions';

function dayOf(session: DrinkingSession, timezone = 'UTC') {
  const day = sessionDay(session, timezone);
  return day === undefined ? undefined : toDayKey(day);
}

function startingIn(zone: string, startedAt: string): DrinkingSession {
  return makeSession(
    startedAt,
    {beer: 1},
    {timezone: zone as SelectedTimezone},
  );
}

describe('sessionDay', () => {
  it('counts a session on the day it started in its own time zone', () => {
    const instant = '2026-12-31T23:30:00Z';
    expect(dayOf(startingIn('Europe/Prague', instant))).toBe('2027-01-01');
    expect(dayOf(startingIn('America/New_York', instant))).toBe('2026-12-31');
    expect(dayOf(startingIn('Asia/Kathmandu', instant))).toBe('2027-01-01');
  });

  it('takes the zone it is given for a session without one', () => {
    const session = makeSession(
      '2026-12-31T23:30:00Z',
      {},
      {timezone: undefined},
    );
    expect(dayOf(session, 'Europe/Prague')).toBe('2027-01-01');
    expect(dayOf(session, 'UTC')).toBe('2026-12-31');
  });

  it.each([
    // Clocks go forward at 01:00 UTC on 29 March, and back on 25 October.
    ['2026-03-28T23:30:00Z', '2026-03-29'],
    ['2026-03-29T21:30:00Z', '2026-03-29'],
    ['2026-03-29T22:30:00Z', '2026-03-30'],
    ['2026-10-24T22:30:00Z', '2026-10-25'],
    ['2026-10-25T22:30:00Z', '2026-10-25'],
    ['2026-10-25T23:30:00Z', '2026-10-26'],
  ])('is right around a clock change (%s is %s in Prague)', (at, day) => {
    expect(dayOf(startingIn('Europe/Prague', at))).toBe(day);
  });

  it('stays with the calendar when the saved time fields say another day', () => {
    // Left from a drink at the start, saved before the zone was changed and
    // moved since: the fields are tagged with the new zone all the same.
    const session = startingIn('Europe/Prague', '2026-12-10T23:30:00Z');
    // An older version kept them, and they can still be on the device.
    const stale = {
      ...session,
      drinksTimeParts: {
        tz: 'Europe/Prague',
        byTs: {
          [session.start_time]: {d: '2026-12-10', h: 23, w: '2026-W50', dow: 4},
        },
      },
    };
    const calendar = groupSessionsByMonth(
      {stale},
      'UTC',
      CONST.DAY_BOUNDARY.MIDNIGHT,
    );
    const [calendarDay] = calendar.get('2026-12')?.keys() ?? [];
    expect(calendarDay).toBe('2026-12-11');
    expect(dayOf(stale)).toBe(calendarDay);
  });

  it.each([NaN, Infinity, undefined, 0, -5, 9e15])(
    'has no day for a start of %p',
    start => {
      const session = {
        ...makeSession('2026-12-10T12:00:00Z'),
        start_time: start,
      } as DrinkingSession;
      expect(dayOf(session)).toBeUndefined();
    },
  );

  it('still counts a session with a zone the engine does not know', () => {
    expect(dayOf(startingIn('Mars/Olympus', '2026-12-10T12:00:00Z'))).toBe(
      '2026-12-10',
    );
  });
});
