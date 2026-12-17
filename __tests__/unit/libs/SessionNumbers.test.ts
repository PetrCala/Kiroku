import {
  getSessionNumbers,
  isSessionLive,
  MAX_SINGLE_DRINK_BLOCKS,
} from '@libs/SessionNumbers';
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
    [0, 'green'],
    [5, 'yellow'],
    [10, 'orange'],
    [11, 'red'],
  ] as const)("gives %d units the palette's %s", (count, color) => {
    const numbers = getSessionNumbers(
      session(count > 0 ? beers(count) : {}),
      options,
    );

    expect(numbers.unitsColor).toBe(PALETTES.classic[color]);
    expect(numbers.isBlackout).toBe(false);
  });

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

describe('drinkBlocks', () => {
  const {yellow, orange, red, black} = PALETTES.classic;
  const blocksOf = (
    overrides: Partial<DrinkingSession>,
    extra: Partial<typeof options> = {},
  ) => getSessionNumbers(session(overrides), {...options, ...extra});
  const sum = (blocks: Array<{units: number}>) =>
    blocks.reduce((total, block) => total + block.units, 0);

  it('puts the drinks in the order of time, not of insertion', () => {
    const {drinkBlocks} = blocksOf({
      entries: {
        a: entry('cocktail', {ts: START + 2 * HOUR}),
        b: entry('small_beer', {ts: START}),
        c: entry('beer', {ts: START + HOUR}),
      },
    });

    expect(drinkBlocks.map(block => block.units)).toEqual([0.5, 1, 1.5]);
  });

  it('makes one block per drink of an entry with a count above 1', () => {
    const {drinkBlocks} = blocksOf(beers(3));

    expect(drinkBlocks).toEqual([
      {units: 1, color: yellow},
      {units: 1, color: yellow},
      {units: 1, color: yellow},
    ]);
  });

  it('makes a fractional rest one smaller block', () => {
    const {drinkBlocks} = blocksOf(beers(2.5));

    expect(drinkBlocks.map(block => block.units)).toEqual([1, 1, 0.5]);
  });

  it('changes colour on the drink that crosses the owner thresholds', () => {
    const {drinkBlocks} = blocksOf(beers(11));

    expect(drinkBlocks.map(block => block.color)).toEqual([
      ...Array<string>(5).fill(yellow),
      ...Array<string>(5).fill(orange),
      red,
    ]);
  });

  it('sizes half-unit drinks by their factor', () => {
    const {drinkBlocks} = blocksOf({
      entries: {a: entry('small_beer', {count: 2}), b: entry('weak_shot')},
    });

    expect(drinkBlocks.map(block => block.units)).toEqual([0.5, 0.5, 0.5]);
  });

  it('leaves out a drink that counts 0 units', () => {
    const {drinkBlocks} = blocksOf(
      {entries: {a: entry('beer'), b: entry('wine', {ts: START + 1})}},
      {
        preferences: {
          ...preferences,
          drinks_to_units: {...preferences.drinks_to_units, wine: 0},
        },
      },
    );

    expect(drinkBlocks).toHaveLength(1);
  });

  it('has no blocks without drinks or without preferences', () => {
    expect(blocksOf({}).drinkBlocks).toEqual([]);
    expect(blocksOf(beers(2), {preferences: undefined}).drinkBlocks).toEqual(
      [],
    );
  });

  it("gives every block of a blackout the palette's black", () => {
    const {drinkBlocks} = blocksOf({...beers(7), blackout: true});

    expect(drinkBlocks).toHaveLength(7);
    expect(drinkBlocks.every(block => block.color === black)).toBe(true);
  });

  it('reads a legacy session', () => {
    const {drinkBlocks} = getSessionNumbers(
      {
        start_time: START,
        end_time: START + HOUR,
        timezone: 'UTC' as SelectedTimezone,
        ongoing: false,
        drinks: {[START]: {beer: 2}, [START + HOUR]: {cocktail: 1}},
      },
      options,
    );

    expect(drinkBlocks.map(block => block.units)).toEqual([1, 1, 1.5]);
  });

  it("ends on the session's colour even with factors like 0.1", () => {
    const tenths = {
      ...preferences,
      drinks_to_units: {...preferences.drinks_to_units, beer: 0.1},
      units_to_colors: {yellow: 0.3, orange: 0.6},
    };
    for (const count of [3, 6, 7, 30]) {
      const numbers = blocksOf(beers(count), {preferences: tenths});

      expect(numbers.drinkBlocks.at(-1)?.color).toBe(numbers.unitsColor);
    }
  });

  it('adds up to the units of the session', () => {
    const night = {
      entries: {
        a: entry('beer', {count: 2.5}),
        b: entry('cocktail', {count: 3, ts: START + 1}),
        c: entry('weak_shot', {count: 4, ts: START + 2}),
      },
    };
    const numbers = blocksOf(night);

    expect(sum(numbers.drinkBlocks)).toBeCloseTo(numbers.units, 9);
  });

  it('merges more than 48 drinks into one block per level', () => {
    const numbers = blocksOf(beers(MAX_SINGLE_DRINK_BLOCKS + 2), {
      preferences: {...preferences, units_to_colors: {yellow: 10, orange: 30}},
    });

    expect(numbers.drinkBlocks).toEqual([
      {units: 10, color: yellow},
      {units: 20, color: orange},
      {units: 20, color: red},
    ]);
  });

  it('keeps 48 drinks single and merges the 49th', () => {
    const single = blocksOf(beers(MAX_SINGLE_DRINK_BLOCKS)).drinkBlocks;
    const merged = blocksOf(beers(MAX_SINGLE_DRINK_BLOCKS + 1)).drinkBlocks;

    expect(single).toHaveLength(MAX_SINGLE_DRINK_BLOCKS);
    expect(merged).toHaveLength(3);
  });

  it('merges across entries and keeps the rest of a fractional count', () => {
    const numbers = blocksOf({
      entries: {
        a: entry('beer', {count: 30.5}),
        b: entry('beer', {count: 30, ts: START + 1}),
      },
    });

    expect(numbers.drinkBlocks.map(block => block.color)).toEqual([
      yellow,
      orange,
      red,
    ]);
    expect(sum(numbers.drinkBlocks)).toBeCloseTo(60.5, 9);
    expect(numbers.drinkBlocks.at(-1)?.color).toBe(numbers.unitsColor);
  });

  it('merges a long blackout into one black block', () => {
    const numbers = blocksOf({...beers(100), blackout: true});

    expect(numbers.drinkBlocks).toEqual([{units: 100, color: black}]);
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
