import {
  getPickedFriendIDs,
  getTakesPartUntil,
  isTurnedOnElsewhere,
  isTurnedOnHere,
  isTurnOffOwed,
  withoutOwedTurnOffs,
} from '@libs/Nearby/rules';
import CONST from '@src/CONST';
import type {DrinkingSession, SessionEntry} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';

const HOUR = 60 * 60 * 1000;
const START = 1_790_000_000_000;

const session = (changes: Partial<DrinkingSession>): DrinkingSession => ({
  id: 'session',
  start_time: START,
  type: CONST.SESSION.TYPES.LIVE,
  ongoing: true,
  ...changes,
});

describe('one device', () => {
  const on = {nearby_enabled: true, nearby_device: 'phone'};

  it('is on only on the device it was turned on for', () => {
    expect(isTurnedOnHere(on, 'phone')).toBe(true);
    expect(isTurnedOnElsewhere(on, 'phone')).toBe(false);
    expect(isTurnedOnHere(on, 'tablet')).toBe(false);
    expect(isTurnedOnElsewhere(on, 'tablet')).toBe(true);
  });

  it('is neither here nor elsewhere while this device is not known', () => {
    expect(isTurnedOnHere(on, undefined)).toBe(false);
    expect(isTurnedOnHere({nearby_enabled: true}, undefined)).toBe(false);
    expect(isTurnedOnElsewhere(on, undefined)).toBe(false);
    expect(isTurnedOnElsewhere(on, null)).toBe(false);
  });

  it('is off without the switch', () => {
    expect(isTurnedOnHere({nearby_device: 'phone'}, 'phone')).toBe(false);
    expect(isTurnedOnElsewhere({nearby_device: 'phone'}, 'x')).toBe(false);
    expect(isTurnedOnHere(undefined, 'phone')).toBe(false);
  });
});

describe('what is owed off', () => {
  const on = {
    nearby_enabled: true,
    nearby_device: 'phone',
    nearby_friends: {kuba: true, eva: true} as const,
  };

  it('is nothing once every entry is gone', () => {
    expect(isTurnOffOwed(undefined)).toBe(false);
    expect(isTurnOffOwed({})).toBe(false);
    expect(isTurnOffOwed({friends: {}})).toBe(false);
    expect(isTurnOffOwed({friends: {kuba: true}})).toBe(true);
    expect(withoutOwedTurnOffs(on, {friends: {}})).toBe(on);
  });

  it('comes off what the server says', () => {
    expect(
      isTurnedOnHere(withoutOwedTurnOffs(on, {everything: true}), 'phone'),
    ).toBe(false);
    const withoutKuba = withoutOwedTurnOffs(on, {friends: {kuba: true}});
    expect(isTurnedOnHere(withoutKuba, 'phone')).toBe(true);
    expect(getPickedFriendIDs(withoutKuba, ['kuba', 'eva'])).toEqual(['eva']);
  });
});

it('counts only picked people who are still friends', () => {
  expect(
    getPickedFriendIDs({nearby_friends: {kuba: true, former: true}}, [
      'kuba',
      'eva',
    ]),
  ).toEqual(['kuba']);
  expect(getPickedFriendIDs(undefined, ['kuba'])).toEqual([]);
});

describe('getTakesPartUntil', () => {
  it('is three hours from the start while there is no drink', () => {
    expect(getTakesPartUntil(session({}))).toBe(START + 3 * HOUR);
  });

  it('is three hours from the last drink', () => {
    const drinks = {
      [START + HOUR]: {beer: 1},
      [START + 2 * HOUR]: {wine: 1},
    };
    expect(getTakesPartUntil(session({drinks}))).toBe(START + 5 * HOUR);
  });

  describe('with drinks entered after their own time', () => {
    const LAST = START + 2 * HOUR;
    const entry = {
      key: 'beer',
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: 'me',
      target_uid: 'me',
    } as const;
    const getUntil = (entries: SessionEntries) =>
      getTakesPartUntil(
        session({schema_version: CONST.SESSION.SCHEMA_VERSION, entries}),
      );
    const first = {...entry, ts: START + HOUR, created_at: START + HOUR};

    it.each([
      ['at once', LAST],
      ['30 minutes later', LAST + CONST.NEARBY.LATE_ENTRY_MS],
      ['before it', LAST - HOUR],
    ])('goes by one entered %s', (_name, createdAt) => {
      const last = {...entry, ts: LAST, created_at: createdAt};
      expect(getUntil({first, last})).toBe(LAST + 3 * HOUR);
    });

    it('goes by one that does not say when it was entered', () => {
      const last = {...entry, ts: LAST} as SessionEntry;
      expect(getUntil({first, last})).toBe(LAST + 3 * HOUR);
    });

    it('goes by the one before when it was entered any later', () => {
      const createdAt = LAST + CONST.NEARBY.LATE_ENTRY_MS + 1;
      const last = {...entry, ts: LAST, created_at: createdAt};
      expect(getUntil({first, last})).toBe(START + 4 * HOUR);
    });

    it('goes by the start when all of them were', () => {
      const only = {...first, created_at: START + 9 * HOUR};
      expect(getUntil({only})).toBe(START + 3 * HOUR);
    });
  });

  it.each([
    ['nothing', undefined],
    ['one that has ended', session({ongoing: undefined})],
    ['a private one', session({visibility: 'private'})],
  ])('is never for %s', (_name, value) => {
    expect(getTakesPartUntil(value)).toBeUndefined();
  });
});
