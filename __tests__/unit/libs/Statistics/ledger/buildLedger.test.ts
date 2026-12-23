/* eslint-disable @typescript-eslint/naming-convention -- the keys are dates, colour steps and hours */

import * as LocalParts from '@libs/Statistics/localParts';
import {buildLedger, personEntries, toDayKey} from '@libs/Statistics/ledger';
import {getSharedEntries} from '@libs/SharedSessionTimeline';
import CONST from '@src/CONST';
import type {DrinkingSessionList, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {
  makeHistory,
  makeLedger,
  makeSession,
  PERSON,
  UNITS,
} from '../../../../utils/ledgerSessions';

jest.mock('@libs/Statistics/localParts', () => {
  const actual = jest.requireActual<typeof LocalParts>(
    '@libs/Statistics/localParts',
  );
  return {...actual, resolveLocalParts: jest.fn(actual.resolveLocalParts)};
});

/** Called once for every session that is read, and not served from the cache. */
const mockedResolve = jest.mocked(LocalParts.resolveLocalParts);

const START = Date.parse('2026-12-04T19:00:00Z');

function makeEntry(rest: Partial<SessionEntry>): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: 'phone',
    author_uid: PERSON,
    target_uid: PERSON,
    created_at: START,
    ...rest,
  };
}

describe('buildLedger', () => {
  it('is empty without sessions', () => {
    [undefined, null, {}].forEach(sessions => {
      expect(
        buildLedger(sessions, {
          personId: PERSON,
          drinksToUnits: UNITS,
          timezone: 'UTC',
        }),
      ).toEqual({personId: PERSON, days: [], firstDay: undefined});
    });
  });

  it('adds up the sessions of a day and keeps the days in order', () => {
    const ledger = makeLedger({
      late: makeSession('2026-12-05T21:00:00Z', {beer: 2, wine: 1}),
      before: makeSession('2025-12-31T10:00:00Z', {beer: 1}),
      early: makeSession('2026-12-05T11:00:00Z', {beer: 1}, {blackout: true}),
    });
    expect(ledger.days.map(({day}) => toDayKey(day))).toEqual([
      '2025-12-31',
      '2026-12-05',
    ]);
    expect(ledger.firstDay).toBe(ledger.days.at(0)?.day);
    const day = ledger.days.at(1);
    expect(day?.units).toBeCloseTo(4.1);
    expect(day?.drinks).toBe(4);
    expect(day?.isBlackout).toBe(true);
    expect(day?.sessions.map(({sessionId}) => sessionId)).toEqual([
      'early',
      'late',
    ]);
    expect(day?.sessions.at(1)?.byDrink).toEqual([
      {key: 'beer', units: 2, drinks: 2},
      {key: 'wine', units: 1.1, drinks: 1},
    ]);
    // 500 ml at 5% is 19.725 g of alcohol, and a standard drink is 10 g.
    expect(day?.sessions.at(0)?.sdu).toBeCloseTo(1.9725);
  });

  it('puts sessions from different zones on the day each of them had', () => {
    const inZone = (zone: string) =>
      makeSession(
        '2026-12-05T23:30:00Z',
        {beer: 1},
        {timezone: zone as SelectedTimezone},
      );
    const ledger = makeLedger({
      tokyo: inZone('Asia/Tokyo'),
      newYork: inZone('America/New_York'),
    });
    expect(ledger.days.map(({day}) => toDayKey(day))).toEqual([
      '2026-12-05',
      '2026-12-06',
    ]);
  });

  it('counts a session with no drinks as a day of 0 units', () => {
    const ledger = makeLedger(makeHistory({'2026-12-05': 0}));
    expect(ledger.days).toHaveLength(1);
    expect(ledger.days.at(0)).toMatchObject({units: 0, drinks: 0});
  });

  it('counts drinks but no units while the units are not known', () => {
    const ledger = makeLedger(makeHistory({'2026-12-05': 3}), {
      drinksToUnits: undefined,
    });
    expect(ledger.days.at(0)).toMatchObject({units: 0, drinks: 3});
  });

  it('leaves out empty slots and sessions without a usable start', () => {
    const ledger = makeLedger({
      ...makeHistory({'2026-12-05': 1}),
      broken: {...makeSession('2026-12-05T12:00:00Z'), start_time: NaN},
      gone: null,
    } as unknown as DrinkingSessionList);
    expect(ledger.days).toHaveLength(1);
    expect(ledger.days.at(0)?.sessions).toHaveLength(1);
  });

  it('takes a running session for a live one whatever its type', () => {
    const isLive = (rest: Parameters<typeof makeSession>[2]) =>
      makeLedger({s: makeSession('2026-12-05T12:00:00Z', {}, rest)})
        .days.at(0)
        ?.sessions.at(0)?.isLive;
    expect(isLive({type: CONST.SESSION.TYPES.LIVE})).toBe(true);
    expect(isLive({type: undefined, ongoing: true})).toBe(true);
    expect(isLive({type: undefined})).toBe(false);
    expect(isLive({type: CONST.SESSION.TYPES.EDIT})).toBe(false);
  });

  describe('the first day', () => {
    const sessions = makeHistory({'2026-12-05': 1});

    it('is that of an older session the device does not hold yet', () => {
      const {firstDay, days} = makeLedger(sessions, {
        firstSessionMs: Date.parse('2024-02-29T23:30:00Z'),
        timezone: 'Europe/Prague',
      });
      expect(firstDay && toDayKey(firstDay)).toBe('2024-03-01');
      expect(days).toHaveLength(1);
      expect(
        makeLedger({}, {firstSessionMs: Date.parse('2024-02-29T12:00:00Z')})
          .firstDay,
      ).toBeDefined();
    });

    it('is never later than the oldest session held', () => {
      const {firstDay} = makeLedger(sessions, {
        firstSessionMs: Date.parse('2026-12-09T12:00:00Z'),
      });
      expect(firstDay && toDayKey(firstDay)).toBe('2026-12-05');
    });

    it('is never later than the day of the next session, whatever its zone', () => {
      const {firstDay} = makeLedger(
        {
          newYork: makeSession(
            '2026-12-05T02:00:00Z',
            {beer: 1},
            {timezone: 'America/New_York' as SelectedTimezone},
          ),
        },
        {firstSessionMs: Date.parse('2026-12-05T01:00:00Z')},
      );
      expect(firstDay && toDayKey(firstDay)).toBe('2026-12-04');
    });

    it.each([0, -1, NaN])('is not taken from a stored date of %p', stored => {
      const {firstDay} = makeLedger(sessions, {firstSessionMs: stored});
      expect(firstDay && toDayKey(firstDay)).toBe('2026-12-05');
      expect(makeLedger({}, {firstSessionMs: stored}).firstDay).toBeUndefined();
    });
  });

  describe('a shared session', () => {
    const shared = {
      schema_version: 2,
      visibility: 'friends',
      start_time: START,
      end_time: START,
      ongoing: false,
      timezone: 'UTC',
      members: {},
      entries: {
        mine: makeEntry({count: 2}),
        friends: makeEntry({target_uid: 'friend', count: 3}),
        unclaimed: makeEntry({target_uid: 'unclaimed'}),
        declined: makeEntry({declined: true}),
        removed: makeEntry({deleted: true}),
      },
    } as unknown as SharedSession;

    it('gives each member their own drinks', () => {
      expect(
        personEntries(getSharedEntries(shared), PERSON).map(({id}) => id),
      ).toEqual(['mine']);
      const drinksOf = (personId: string) =>
        buildLedger(
          {shared},
          {personId, drinksToUnits: UNITS, timezone: 'UTC'},
        ).days.at(0)?.drinks;
      expect(drinksOf(PERSON)).toBe(2);
      expect(drinksOf('friend')).toBe(3);
      expect(drinksOf('stranger')).toBe(0);
      expect(drinksOf(PERSON)).toBe(2);
    });

    it('counts all of a person’s own copy, like the calendar', () => {
      const {entries} = shared;
      const ledger = makeLedger({
        copy: makeSession(
          '2026-12-04T19:00:00Z',
          {},
          {schema_version: 2, shared: true, drinks: undefined, entries},
        ),
      });
      expect(ledger.days.at(0)?.drinks).toBe(7);
    });
  });

  describe('reading each session once', () => {
    const recordsOf = (sessions: DrinkingSessionList, options = {}) =>
      new Map(
        makeLedger(sessions, options)
          .days.flatMap(day => day.sessions)
          .map(record => [record.sessionId, record]),
      );

    it('reads only the edited session again', () => {
      const sessions = makeHistory({
        '2026-12-01': 1,
        '2026-12-02': 2,
        '2026-12-03': 3,
      });
      mockedResolve.mockClear();
      const first = recordsOf(sessions);
      expect(mockedResolve).toHaveBeenCalledTimes(3);

      const edited = {
        ...sessions,
        's-2026-12-02': makeSession('2026-12-02T12:00:00Z', {beer: 5}),
      };
      const second = recordsOf(edited);
      expect(mockedResolve).toHaveBeenCalledTimes(4);
      expect(second.get('s-2026-12-02')?.units).toBe(5);
      expect(second.get('s-2026-12-01')).toBe(first.get('s-2026-12-01'));
      expect(second.get('s-2026-12-03')).toBe(first.get('s-2026-12-03'));

      recordsOf(edited);
      expect(mockedResolve).toHaveBeenCalledTimes(4);
    });

    it('keeps two ids with one session apart', () => {
      const session = makeSession('2026-12-01T12:00:00Z', {beer: 1});
      const records = recordsOf({first: session, second: session});
      expect([...records.keys()]).toEqual(['first', 'second']);
    });

    it('reads them again for other units and another zone', () => {
      const sessions = makeHistory({'2026-12-01': 1});
      const first = recordsOf(sessions);
      const doubled = {...UNITS, beer: 2};
      expect(
        recordsOf(sessions, {drinksToUnits: doubled}).get('s-2026-12-01')
          ?.units,
      ).toBe(2);
      const back = recordsOf(sessions).get('s-2026-12-01');
      expect(back).toEqual(first.get('s-2026-12-01'));
      mockedResolve.mockClear();
      recordsOf(sessions, {timezone: 'Asia/Tokyo'});
      expect(mockedResolve).toHaveBeenCalledTimes(1);
    });
  });
});
