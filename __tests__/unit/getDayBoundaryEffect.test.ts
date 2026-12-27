/**
 * The line under the picker: what the chosen hour does to the user's own
 * sessions, in both languages (docs/day-boundary.md).
 */
import getDayBoundaryEffect, {
  getMovableSessions,
} from '@components/DayBoundary/getDayBoundaryEffect';
import {getMovedSessions} from '@libs/DayBoundaryPreview';
import type {DayBoundaryEffectText} from '@components/DayBoundary/getDayBoundaryEffect';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {translate} from '@libs/Localize';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {DayStartHour} from '@src/types/onyx/Preferences';

const {EN, CS_CZ} = CONST.LOCALES;
const TODAY = Date.UTC(2026, 11, 14, 12);

/** A session in Prague, where December is an hour ahead of UTC. */
const inPrague = (
  start: number,
  own: Partial<DrinkingSession> = {},
): DrinkingSession => ({
  start_time: start - 60 * 60 * 1000,
  timezone: 'Europe/Prague',
  type: CONST.SESSION.TYPES.LIVE,
  ...own,
});

/** `count` nights with a session at 01:30, the latest on Saturday 12 December. */
const nights = (count: number): DrinkingSessionList =>
  Object.fromEntries(
    Array.from({length: count}, (_, index) => [
      `night-${index}`,
      inPrague(Date.UTC(2026, 11, 12 - index, 1, 30)),
    ]),
  );

const describeEffect = (
  sessions: DrinkingSessionList | undefined,
  hours: {from?: DayStartHour; to: DayStartHour},
  locale: Locale = EN,
  isHistoryComplete = true,
): DayBoundaryEffectText => {
  const translateTo: LocaleContextProps['translate'] = (key, ...params) =>
    translate(locale, key, ...params);
  return getDayBoundaryEffect({
    sessions,
    isHistoryComplete,
    from: hours.from ?? 0,
    to: hours.to,
    today: TODAY,
    translate: translateTo,
    locale,
  });
};

describe('the hour that is in force already', () => {
  it('changes nothing', () => {
    expect(describeEffect(nights(3), {from: 6, to: 6})).toEqual({
      change: 'Nothing changes.',
      detail: undefined,
    });
    expect(describeEffect(nights(3), {from: 6, to: 6}, CS_CZ)).toEqual({
      change: 'Nic se nemění.',
      detail: undefined,
    });
  });

  it('says what stays when it is midnight', () => {
    expect(describeEffect(nights(3), {to: 0})).toEqual({
      change: 'Nothing changes.',
      detail: 'A new day keeps starting at midnight.',
    });
    expect(describeEffect(nights(3), {to: 0}, CS_CZ)).toEqual({
      change: 'Nic se nemění.',
      detail: 'Nový den bude dál začínat o půlnoci.',
    });
  });

  it('needs no history to say so', () => {
    expect(describeEffect(undefined, {to: 0}, EN, false).change).toBe(
      'Nothing changes.',
    );
  });
});

describe('a later hour', () => {
  it.each([
    [1, '1 of your sessions moves to the day before.'],
    [2, '2 of your sessions move to the day before.'],
    [5, '5 of your sessions move to the day before.'],
  ])('counts %i in English', (count, change) => {
    expect(describeEffect(nights(count), {to: 6})).toEqual({
      change,
      detail: 'Latest: Saturday 12 December, 01:30.',
    });
  });

  it.each([
    [1, '1 z vašich relací se přesune o den zpět.'],
    [2, '2 z vašich relací se přesunou o den zpět.'],
    [4, '4 z vašich relací se přesunou o den zpět.'],
    [5, '5 z vašich relací se přesune o den zpět.'],
    [9, '9 z vašich relací se přesune o den zpět.'],
  ])('counts %i in Czech', (count, change) => {
    expect(describeEffect(nights(count), {to: 6}, CS_CZ)).toEqual({
      change,
      detail: 'Poslední: sobota 12. prosince, 01:30.',
    });
  });

  it('may move nothing', () => {
    // 01:30 is still on its own side of 01:00.
    expect(describeEffect(nights(3), {to: 1})).toEqual({
      change: 'None of your sessions change day.',
    });
    expect(describeEffect({}, {to: 6}, CS_CZ)).toEqual({
      change: 'Žádná z vašich relací nezmění den.',
    });
  });

  it('leaves out what was entered by date', () => {
    const sessions = {
      entered: inPrague(Date.UTC(2026, 11, 13, 0, 1), {
        type: CONST.SESSION.TYPES.EDIT,
      }),
      ...nights(1),
    };
    expect(describeEffect(sessions, {to: 6})).toEqual({
      change: '1 of your sessions moves to the day before.',
      detail: 'Latest: Saturday 12 December, 01:30.',
    });
  });

  it('gives the year of a session from another one', () => {
    const sessions = {old: inPrague(Date.UTC(2025, 11, 13, 1, 30))};
    expect(describeEffect(sessions, {to: 6}).detail).toBe(
      'Latest: Saturday 13 December 2025, 01:30.',
    );
    expect(describeEffect(sessions, {to: 6}, CS_CZ).detail).toBe(
      'Poslední: sobota 13. prosince 2025, 01:30.',
    );
  });
});

describe('an earlier hour', () => {
  it('moves sessions to the day after', () => {
    expect(describeEffect(nights(1), {from: 6, to: 0}).change).toBe(
      '1 of your sessions moves to the day after.',
    );
    expect(describeEffect(nights(9), {from: 6, to: 0})).toEqual({
      change: '9 of your sessions move to the day after.',
      detail: 'Latest: Saturday 12 December, 01:30.',
    });
  });

  it.each([
    [1, '1 z vašich relací se přesune o den dopředu.'],
    [3, '3 z vašich relací se přesunou o den dopředu.'],
    [6, '6 z vašich relací se přesune o den dopředu.'],
  ])('counts %i in Czech', (count, change) => {
    expect(describeEffect(nights(count), {from: 6, to: 0}, CS_CZ).change).toBe(
      change,
    );
  });

  it('only counts what is between the two hours', () => {
    expect(describeEffect(nights(3), {from: 6, to: 2}).change).toBe(
      'None of your sessions change day.',
    );
  });
});

describe('without the whole history', () => {
  it('names the hours and no number', () => {
    expect(describeEffect(nights(3), {to: 6}, EN, false)).toEqual({
      change:
        'Sessions that started between 00:00 and 06:00 move to the day before.',
    });
    expect(describeEffect(nights(3), {to: 6}, CS_CZ, false)).toEqual({
      change: 'Relace zahájené mezi 00:00 a 06:00 se přesunou o den zpět.',
    });
  });

  it('puts the earlier hour first on the way back too', () => {
    expect(describeEffect(nights(3), {from: 6, to: 2}, EN, false)).toEqual({
      change:
        'Sessions that started between 02:00 and 06:00 move to the day after.',
    });
    expect(describeEffect(nights(3), {from: 6, to: 2}, CS_CZ, false)).toEqual({
      change: 'Relace zahájené mezi 02:00 a 06:00 se přesunou o den dopředu.',
    });
  });
});

describe('the sessions the picker goes over', () => {
  const at = (hour: number, minute = 0) =>
    inPrague(Date.UTC(2026, 11, 12, hour, minute));
  const sessions: DrinkingSessionList = {
    midnight: at(0),
    night: at(1, 30),
    morning: at(11, 59),
    noon: at(12),
    evening: at(20, 30),
    entry: {...at(0), type: CONST.SESSION.TYPES.EDIT},
  };

  it('leaves out those that no hour moves', () => {
    expect(Object.keys(getMovableSessions(sessions)).sort()).toEqual([
      'midnight',
      'morning',
      'night',
    ]);
  });

  it('gives the same answer as the whole history for any two hours', () => {
    const movable = getMovableSessions(sessions);
    CONST.DAY_BOUNDARY.HOURS.forEach(from =>
      CONST.DAY_BOUNDARY.HOURS.forEach(to =>
        expect(getMovedSessions(movable, {from, to})).toEqual(
          getMovedSessions(sessions, {from, to}),
        ),
      ),
    );
  });
});
