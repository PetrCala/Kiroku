import {getSessionNumbers, isSessionLive} from '@libs/SessionNumbers';
import {PALETTES} from '@libs/SessionColorPalettes';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const HOUR = 60 * 60 * 1000;
const START = Date.UTC(2026, 8, 18, 19, 0, 0);
const NOW = START + 2 * HOUR;
const OWNER = 'friend-uid';

const preferences = {
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    wine: 1,
    weak_shot: 0.5,
    strong_shot: 1,
    cocktail: 1.5,
    other: 1,
  },
  units_to_colors: {yellow: 5, orange: 10},
};

const options = {
  preferences,
  palette: PALETTES.classic,
  ownerID: OWNER,
  now: NOW,
};

function entry(key: DrinkKey, overrides: Partial<SessionEntry> = {}) {
  return {
    ts: START,
    key,
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: OWNER,
    target_uid: OWNER,
    created_at: START,
    ...overrides,
  };
}

/** A finished live session, v2. */
function session(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    start_time: START,
    end_time: START + HOUR,
    timezone: 'UTC' as SelectedTimezone,
    ongoing: false,
    entries: {},
    ...overrides,
  };
}

const beers = (count: number) => ({entries: {a: entry('beer', {count})}});

describe('getSessionNumbers', () => {
  it("adds up the units by the owner's own factors", () => {
    const night = session({
      entries: {a: entry('beer', {count: 2}), b: entry('cocktail')},
    });

    expect(getSessionNumbers(night, options).units).toBe(3.5);
    expect(
      getSessionNumbers(night, {
        ...options,
        preferences: {
          ...preferences,
          drinks_to_units: {...preferences.drinks_to_units, beer: 2},
        },
      }).units,
    ).toBe(5.5);
  });

  it.each([
    [0, 0, 'green'],
    [5, 1, 'yellow'],
    [10, 2, 'orange'],
    [11, 3, 'red'],
  ] as const)(
    "puts %d units on step %d, in that step's colour",
    (count, step, color) => {
      const numbers = getSessionNumbers(
        session(count > 0 ? beers(count) : {}),
        options,
      );

      expect(numbers.unitsStep).toBe(step);
      expect(numbers.unitsColor).toBe(PALETTES.classic[color]);
      expect(numbers.isBlackout).toBe(false);
    },
  );

  it("gives a blackout the palette's black, whatever the units", () => {
    const numbers = getSessionNumbers(
      session({...beers(2), blackout: true}),
      options,
    );

    expect(numbers.isBlackout).toBe(true);
    expect(numbers.unitsColor).toBe(PALETTES.classic.black);
  });

  it('counts drinks by type in the order shared by everybody, without deleted ones', () => {
    const numbers = getSessionNumbers(
      session({
        entries: {
          a: entry('cocktail'),
          b: entry('beer', {count: 2}),
          c: entry('small_beer'),
          d: entry('beer'),
          gone: {...entry('wine'), deleted: true},
        },
      }),
      options,
    );

    expect(numbers.drinkCounts).toEqual([
      {key: 'small_beer', count: 1},
      {key: 'beer', count: 3},
      {key: 'cocktail', count: 1},
    ]);
  });

  it('reads a legacy session through the same adapter', () => {
    const numbers = getSessionNumbers(
      {
        start_time: START,
        end_time: START + HOUR,
        timezone: 'UTC' as SelectedTimezone,
        ongoing: false,
        drinks: {[START]: {beer: 2}, [START + HOUR]: {wine: 1}},
      },
      options,
    );

    expect(numbers.units).toBe(3);
    expect(numbers.drinkCounts).toEqual([
      {key: 'beer', count: 2},
      {key: 'wine', count: 1},
    ]);
  });

  describe('duration', () => {
    const durationOf = (overrides: Partial<DrinkingSession>, now = NOW) =>
      getSessionNumbers(session(overrides), {...options, now});

    it('is how long a finished session ran', () => {
      expect(durationOf({})).toMatchObject({isLive: false, durationMs: HOUR});
    });

    it('is how long a live one has run so far', () => {
      expect(durationOf({ongoing: true, end_time: undefined})).toMatchObject({
        isLive: true,
        durationMs: 2 * HOUR,
      });
    });

    it('is unknown for a session entered afterwards', () => {
      expect(
        durationOf({type: CONST.SESSION.TYPES.EDIT}).durationMs,
      ).toBeUndefined();
    });

    it('is unknown for one that was never closed', () => {
      const now = START + CONST.SESSION_EXPIRY + 1;
      expect(durationOf({ongoing: true}, now)).toMatchObject({
        isLive: false,
        durationMs: undefined,
      });
    });

    it.each([
      ['no end', undefined],
      ['an end before its start', START - HOUR],
      ['an end equal to its start', START],
    ])('is unknown for a session with %s', (_name, endTime) => {
      expect(durationOf({end_time: endTime}).durationMs).toBeUndefined();
    });
  });
});

describe('isSessionLive', () => {
  it('stops after the same 12 hours as the friend list', () => {
    const running = session({ongoing: true});
    expect(isSessionLive(running, START + CONST.SESSION_EXPIRY)).toBe(true);
    expect(isSessionLive(running, START + CONST.SESSION_EXPIRY + 1)).toBe(
      false,
    );
  });
});
