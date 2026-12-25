/* eslint-disable @typescript-eslint/naming-convention -- the keys are dates, colour steps and hours */

import {hoursOfDay} from '@libs/Statistics/ledger';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {
  makeLedger,
  makeSession,
  windowOf,
} from '../../../../utils/ledgerSessions';

const LIVE: Partial<DrinkingSession> = {type: CONST.SESSION.TYPES.LIVE};

function makeNight(
  startedAt: string,
  times: string[],
  rest: Partial<DrinkingSession> = LIVE,
): DrinkingSession {
  return makeSession(
    startedAt,
    {},
    {
      drinks: Object.fromEntries(
        times.map(time => [Date.parse(time), {cocktail: 1}]),
      ),
      ...rest,
    },
  );
}

function readHours(
  sessions: DrinkingSessionList,
  window = windowOf('2026-12-01', '2026-12-31'),
) {
  const {hours, sessions: count} = hoursOfDay(makeLedger(sessions), window);
  return {
    count,
    drunk: Object.fromEntries(
      hours
        .filter(({drinks}) => drinks > 0)
        .map(({hour, units}) => [hour, units]),
    ),
  };
}

describe('hoursOfDay', () => {
  it('runs from noon to noon', () => {
    const {hours, sessions} = hoursOfDay(
      makeLedger({}),
      windowOf('2026-12-01', '2026-12-31'),
    );
    expect(hours.map(({hour}) => hour)).toEqual([
      12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8,
      9, 10, 11,
    ]);
    expect(sessions).toBe(0);
  });

  it('counts live sessions only, a night on the evening it began', () => {
    const night = makeNight('2026-12-31T20:00:00Z', [
      '2026-12-31T20:30:00Z',
      '2026-12-31T20:45:00Z',
      '2027-01-01T01:10:00Z',
    ]);
    const afterwards = makeNight(
      '2026-12-05T00:10:00Z',
      ['2026-12-05T00:10:00Z'],
      {type: CONST.SESSION.TYPES.EDIT},
    );
    const running = makeNight(
      '2026-12-23T18:00:00Z',
      ['2026-12-23T18:00:00Z'],
      {type: undefined, ongoing: true},
    );
    expect(readHours({night, afterwards, running})).toEqual({
      count: 2,
      drunk: {20: 3, 1: 1.5, 18: 1.5},
    });
    expect(readHours({night}, windowOf('2027-01-01', '2027-01-31')).count).toBe(
      0,
    );
  });

  it('leaves out drinks more than twelve hours away, and sessions left with none', () => {
    expect(
      readHours({
        long: makeNight('2026-12-05T20:00:00Z', [
          '2026-12-05T07:59:59Z',
          '2026-12-05T19:50:00Z',
          '2026-12-06T08:00:00Z',
          '2026-12-06T08:00:01Z',
        ]),
        late: makeNight('2026-12-10T20:00:00Z', ['2026-12-11T20:00:00Z']),
        empty: makeNight('2026-12-12T20:00:00Z', []),
      }),
    ).toEqual({count: 1, drunk: {19: 1.5, 8: 1.5}});
  });

  it('reads the clock of the session, on both sides of a clock change', () => {
    const zone = {...LIVE, timezone: 'Europe/Prague' as SelectedTimezone};
    expect(
      readHours(
        {
          // 01:30 and 03:30 in Prague: the clocks go forward at 02:00.
          spring: makeNight(
            '2026-03-28T22:00:00Z',
            ['2026-03-29T00:30:00Z', '2026-03-29T01:30:00Z'],
            zone,
          ),
        },
        windowOf('2026-03-01', '2026-03-31'),
      ).drunk,
    ).toEqual({1: 1.5, 3: 1.5});
  });
});
