/**
 * @jest-environment node
 */

import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {
  DrinkingSession,
  DrinkingSessionArray,
  DrinkingSessionList,
  DrinkKey,
  DrinksList,
  DrinksToUnits,
} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {getZeroDrinksList} from '@libs/DataHandling';
import Onyx from 'react-native-onyx';
import {randDrinkingSession} from '../../utils/collections/drinkingSessions';
import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

/* eslint-disable @typescript-eslint/naming-convention -- drinks are keyed by ms timestamps and jest mock factories use __esModule */

// The logger schedules a flush that would write to Onyx after the test
// environment is gone; the warnings the guards emit are not what is tested.
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    alert: jest.fn(),
    hmmm: jest.fn(),
  },
}));

const ALL_DRINKS_TO_UNITS: DrinksToUnits = {
  small_beer: 1,
  beer: 1,
  cocktail: 1,
  other: 1,
  strong_shot: 1,
  weak_shot: 1,
  wine: 1,
};

describe('determineSessionMostCommonDrink', () => {
  let session: DrinkingSession;

  beforeEach(() => {
    session = randDrinkingSession(new Date().getTime());
  });

  it('identifies the most common drink with a single type', () => {
    session.drinks = {
      1588412400000: {beer: 3},
    };
    expect(DSUtils.determineSessionMostCommonDrink(session)).toBe(
      CONST.DRINKS.KEYS.BEER,
    );
  });

  it("returns 'other' in case there are multiple units with the highest count", () => {
    session.drinks = {
      1588412400000: {beer: 2, wine: 1},
      1588498800000: {beer: 1, cocktail: 3},
    };
    expect(DSUtils.determineSessionMostCommonDrink(session)).toBe(
      CONST.DRINKS.KEYS.OTHER,
    );
  });

  it('returns null in case all units are set to 0', () => {
    session.drinks = getZeroDrinksList();
    expect(DSUtils.determineSessionMostCommonDrink(session)).toBeNull();
  });

  it('returns null for a session with no drinks', () => {
    session.drinks = {};
    expect(DSUtils.determineSessionMostCommonDrink(session)).toBeNull();
  });
});

describe('calculateTotalUnits', () => {
  it('should return 0 if all drinks are 0', () => {
    const zeroDrinks: DrinksList = {
      1632423423: {
        beer: 0,
        cocktail: 0,
        other: 0,
      },
      1632434223: {
        beer: 0,
      },
    };
    const zeroDrinksToUnits: DrinksToUnits = {
      small_beer: 0,
      beer: 0,
      cocktail: 0,
      other: 0,
      strong_shot: 0,
      weak_shot: 0,
      wine: 0,
    };
    const result = DSUtils.calculateTotalUnits(
      {start_time: 0, drinks: zeroDrinks},
      zeroDrinksToUnits,
    );
    expect(result).toBe(0);
  });

  it('should correctly handle missing keys in DrinksList', () => {
    const partialDrinks: DrinksList = {
      1632423423: {
        beer: 2,
        cocktail: 1,
      },
      1632434223: {
        other: 3,
      },
    };
    const sampleDrinksToUnits: DrinksToUnits = {
      small_beer: 3,
      beer: 5,
      cocktail: 10,
      other: 1,
      strong_shot: 15,
      weak_shot: 5,
      wine: 7,
    };
    const result = DSUtils.calculateTotalUnits(
      {start_time: 0, drinks: partialDrinks},
      sampleDrinksToUnits,
    );
    expect(result).toBe(2 * 5 + 1 * 10 + 3 * 1);
  });

  it('should use the count field when entries are object-shaped', () => {
    const mixedDrinks: DrinksList = {
      1632423423: {
        beer: 2,
        cocktail: {count: 1, volume_ml: 250, abv: 0.1},
      },
      1632434223: {
        other: {count: 3},
      },
    };
    const sampleDrinksToUnits: DrinksToUnits = {
      small_beer: 3,
      beer: 5,
      cocktail: 10,
      other: 1,
      strong_shot: 15,
      weak_shot: 5,
      wine: 7,
    };
    const result = DSUtils.calculateTotalUnits(
      {start_time: 0, drinks: mixedDrinks},
      sampleDrinksToUnits,
    );
    expect(result).toBe(2 * 5 + 1 * 10 + 3 * 1);
  });
});

describe('getOngoingSessionId', () => {
  const base = randDrinkingSession(new Date().getTime());

  it('returns null for empty / nullish input', () => {
    expect(DSUtils.getOngoingSessionId(undefined)).toBeNull();
    expect(DSUtils.getOngoingSessionId(null)).toBeNull();
    expect(DSUtils.getOngoingSessionId({})).toBeNull();
  });

  it('returns the id of the session whose ongoing flag is true', () => {
    const list: DrinkingSessionList = {
      a: {...base, ongoing: false},
      b: {...base, ongoing: true},
    };
    expect(DSUtils.getOngoingSessionId(list)).toBe('b');
  });

  it('drops a finalized session: ongoing:false yields no ongoing id', () => {
    const list: DrinkingSessionList = {
      a: {...base, ongoing: false},
    };
    expect(DSUtils.getOngoingSessionId(list)).toBeNull();
  });

  it('treats a missing ongoing flag as not ongoing', () => {
    const list: DrinkingSessionList = {
      a: {...base, ongoing: undefined},
    };
    expect(DSUtils.getOngoingSessionId(list)).toBeNull();
  });

  it('picks the newest ongoing session by start time, not the first key', () => {
    // Push ids sort chronologically, so the first key is the oldest session:
    // an orphaned live session left behind by an earlier bug.
    const list: DrinkingSessionList = {
      older: {...base, start_time: 1_000, ongoing: true},
      newer: {...base, start_time: 2_000, ongoing: true},
    };
    expect(DSUtils.getOngoingSessionId(list)).toBe('newer');
  });

  it('prefers the given session when it is ongoing, whatever its age', () => {
    const list: DrinkingSessionList = {
      older: {...base, start_time: 1_000, ongoing: true},
      newer: {...base, start_time: 2_000, ongoing: true},
    };
    expect(DSUtils.getOngoingSessionId(list, 'older')).toBe('older');
    // A preferred session that is not ongoing (or not listed) does not win.
    expect(
      DSUtils.getOngoingSessionId(
        {...list, older: {...base, start_time: 1_000, ongoing: false}},
        'older',
      ),
    ).toBe('newer');
    expect(DSUtils.getOngoingSessionId(list, 'missing')).toBe('newer');
  });
});

describe('setLocalSessionCache / compose-on-latest', () => {
  const liveBase: DrinkingSession = {
    ...randDrinkingSession(new Date().getTime()),
    id: 'live-1',
    ongoing: true,
    drinks: {},
  };

  afterEach(() => {
    // Reset the module-level caches the setter mutates.
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, undefined);
    DSUtils.setLocalSessionCache(ONYXKEYS.EDIT_SESSION_DATA, undefined);
  });

  it('makes getDrinkingSessionData return the new value synchronously', () => {
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, liveBase);
    expect(DSUtils.getDrinkingSessionData('live-1')).toBe(liveBase);

    const updated = {...liveBase, note: 'changed'};
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, updated);
    expect(DSUtils.getDrinkingSessionData('live-1')).toBe(updated);
  });

  it('clearing the cache makes getDrinkingSessionData return undefined', () => {
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, liveBase);
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, undefined);
    expect(DSUtils.getDrinkingSessionData('live-1')).toBeUndefined();
  });

  it('three adds then one remove, each composing on the cache, net +2 (dropped-tap repro)', () => {
    // Mirrors what updateDrinks does per tap: read the cache, modify, write
    // back synchronously, without driving any async Onyx.connect refresh in
    // between.
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, liveBase);

    const sequence = [
      CONST.DRINKS.ACTIONS.ADD,
      CONST.DRINKS.ACTIONS.ADD,
      CONST.DRINKS.ACTIONS.ADD,
      CONST.DRINKS.ACTIONS.REMOVE,
    ];
    sequence.forEach(action => {
      const current = DSUtils.getDrinkingSessionData('live-1');
      expect(current).toBeDefined();
      if (!current) {
        return;
      }
      const drinks = DSUtils.modifySessionDrinks(
        current,
        CONST.DRINKS.KEYS.BEER,
        1,
        action,
        ALL_DRINKS_TO_UNITS,
      );
      DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, {
        ...current,
        drinks,
      });
    });

    const final = DSUtils.getDrinkingSessionData('live-1');
    expect(DSUtils.calculateTotalUnits(final, ALL_DRINKS_TO_UNITS)).toBe(2);
  });
});

const UTC = 'UTC' as SelectedTimezone;
const TOKYO = 'Asia/Tokyo' as SelectedTimezone; // UTC+9
const LA = 'America/Los_Angeles' as SelectedTimezone; // UTC-8 (Jan)
const NY = 'America/New_York' as SelectedTimezone;

/**
 * Local-noon `Date` whose `yyyy-MM-dd` label is stable under any process tz:
 * the bucketers read the viewed day via `format(date)`, so a noon anchor keeps
 * that label from drifting while the window is computed in the session tz.
 */
function viewDay(year: number, monthZeroBased: number, day: number): Date {
  return new Date(year, monthZeroBased, day, 12);
}

describe('getSingleDayDrinkingSessions buckets by each session timezone', () => {
  // 06:00 UTC on 2024-01-15 is 15:00 (Jan 15) in Tokyo but 22:00 (Jan 14) in LA.
  const crossInstant = Date.UTC(2024, 0, 15, 6, 0);
  const sessions: DrinkingSessionList = {
    tk: {start_time: crossInstant, timezone: TOKYO},
    la: {start_time: crossInstant, timezone: LA},
  };

  it('includes only the session whose own tz places the instant on that day', () => {
    const onJan15 = DSUtils.getSingleDayDrinkingSessions(
      viewDay(2024, 0, 15),
      sessions,
    ) as DrinkingSessionArray;
    expect(onJan15).toHaveLength(1);
    expect(onJan15[0].timezone).toBe(TOKYO);
  });

  it('buckets the same instant onto the previous day for a behind-UTC tz', () => {
    const onJan14 = DSUtils.getSingleDayDrinkingSessions(
      viewDay(2024, 0, 14),
      sessions,
    ) as DrinkingSessionArray;
    expect(onJan14).toHaveLength(1);
    expect(onJan14[0].timezone).toBe(LA);
  });

  it('returns the keyed subset (not an array) when returnArray is false', () => {
    const subset = DSUtils.getSingleDayDrinkingSessions(
      viewDay(2024, 0, 15),
      sessions,
      false,
    ) as DrinkingSessionList;
    expect(Object.keys(subset)).toEqual(['tk']);
  });

  it('falls back to the base timezone when a session has no timezone', () => {
    // Under the TZ=utc test process the base resolves to UTC, so 06:00 UTC on
    // 2024-01-15 belongs to Jan 15 and not Jan 14.
    const noTz: DrinkingSessionList = {x: {start_time: crossInstant}};
    expect(
      DSUtils.getSingleDayDrinkingSessions(viewDay(2024, 0, 15), noTz),
    ).toHaveLength(1);
    expect(
      DSUtils.getSingleDayDrinkingSessions(viewDay(2024, 0, 14), noTz),
    ).toHaveLength(0);
  });

  it('returns an empty array for undefined sessions', () => {
    expect(
      DSUtils.getSingleDayDrinkingSessions(viewDay(2024, 0, 15), undefined),
    ).toEqual([]);
  });
});

describe('getSingleMonthDrinkingSessions buckets by each session timezone', () => {
  // 20:00 UTC on 2024-01-31 is 05:00 (Feb 1) in Tokyo but 12:00 (Jan 31) in LA.
  const monthEdgeInstant = Date.UTC(2024, 0, 31, 20, 0);
  const arr: DrinkingSessionArray = [
    {start_time: monthEdgeInstant, timezone: TOKYO},
    {start_time: monthEdgeInstant, timezone: LA},
  ];

  it('keeps the behind-UTC session in January and the ahead-of-UTC session in February', () => {
    const january = DSUtils.getSingleMonthDrinkingSessions(
      viewDay(2024, 0, 15),
      arr,
    );
    expect(january).toHaveLength(1);
    expect(january[0].timezone).toBe(LA);

    const february = DSUtils.getSingleMonthDrinkingSessions(
      viewDay(2024, 1, 15),
      arr,
    );
    expect(february).toHaveLength(1);
    expect(february[0].timezone).toBe(TOKYO);
  });

  it('untilToday=true drops sessions later than the current instant', () => {
    // Pin "now" so the until-today clamp is deterministic. The suite baseline
    // is real timers (jest/setupAfterEnv.ts), so install fake ones just for
    // this test and restore in the finally.
    jest.useFakeTimers({now: new Date('2024-01-15T12:00:00Z')});
    try {
      const sameMonth: DrinkingSessionArray = [
        {start_time: Date.UTC(2024, 0, 10, 12), timezone: UTC},
        {start_time: Date.UTC(2024, 0, 20, 12), timezone: UTC},
      ];
      const upToToday = DSUtils.getSingleMonthDrinkingSessions(
        viewDay(2024, 0, 15),
        sameMonth,
        true,
      );
      expect(upToToday).toHaveLength(1);
      expect(upToToday[0].start_time).toBe(Date.UTC(2024, 0, 10, 12));
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('isDifferentDay', () => {
  it('is false when the session tz and target tz agree on the day', () => {
    // 06:00 UTC = 15:00 Jan 15 in Tokyo.
    const session: DrinkingSession = {
      start_time: Date.UTC(2024, 0, 15, 6, 0),
      timezone: TOKYO,
    };
    expect(DSUtils.isDifferentDay(session, TOKYO)).toBe(false);
  });

  it('is true when converting to the target tz crosses midnight', () => {
    // Same instant is Jan 15 in Tokyo but Jan 14 in LA.
    const session: DrinkingSession = {
      start_time: Date.UTC(2024, 0, 15, 6, 0),
      timezone: TOKYO,
    };
    expect(DSUtils.isDifferentDay(session, LA)).toBe(true);
  });

  it('does not flip the day across a same-tz DST transition', () => {
    // NY spring-forward 2025: 07:00 UTC = 03:00 EDT, still 2025-03-09.
    const session: DrinkingSession = {
      start_time: Date.UTC(2025, 2, 9, 7, 0),
      timezone: NY,
    };
    expect(DSUtils.isDifferentDay(session, NY)).toBe(false);
  });

  it('falls back to the device-formatted day when the session has no timezone', () => {
    // No session.timezone → the current day comes from the process tz (UTC here):
    // 23:30 UTC on 2024-01-15 is still Jan 15 locally, but Jan 16 in Tokyo.
    const session: DrinkingSession = {
      start_time: Date.UTC(2024, 0, 15, 23, 30),
    };
    expect(DSUtils.isDifferentDay(session, TOKYO)).toBe(true);
    expect(DSUtils.isDifferentDay(session, UTC)).toBe(false);
  });
});

describe('modifySessionEntries', () => {
  const UID = 'uid-owner';
  let minted = 0;
  const mintId = () => {
    minted += 1;
    return `push-${minted}`;
  };
  const START = 1_700_000_000_000;
  const entry = (ts: number, key: DrinkKey, count: number) => ({
    ts,
    key,
    count,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: ts,
  });
  const liveV2 = (): DrinkingSession => ({
    id: 'v2-live',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    ongoing: true,
    type: CONST.SESSION.TYPES.LIVE,
    entries: {
      older: entry(START, 'beer', 2),
      newer: entry(START + 60_000, 'beer', 1),
      wine: entry(START + 30_000, 'wine', 1),
    },
  });

  it('appends one entry for an add, authored by the caller, at the live time', () => {
    const before = Date.now();
    const {entries, patch, addedTs} = DSUtils.modifySessionEntries(
      liveV2(),
      CONST.DRINKS.KEYS.COCKTAIL,
      2,
      CONST.DRINKS.ACTIONS.ADD,
      ALL_DRINKS_TO_UNITS,
      UID,
      CONST.SESSION.ENTRY_SOURCE.WEB,
      mintId,
    );
    const [id] = Object.keys(patch);
    expect(Object.keys(patch)).toHaveLength(1);
    expect(patch[id]).toEqual({
      ts: addedTs,
      key: 'cocktail',
      count: 2,
      source: 'web',
      author_uid: UID,
      target_uid: UID,
      created_at: addedTs,
    });
    expect(addedTs).toBeGreaterThanOrEqual(before);
    expect(Object.keys(entries)).toHaveLength(4);
    expect(entries[id]).toBe(patch[id]);
  });

  it('adds at the session start for an edit session', () => {
    const edit: DrinkingSession = {
      ...liveV2(),
      ongoing: false,
      type: CONST.SESSION.TYPES.EDIT,
      end_time: START + 3_600_000,
    };
    const {addedTs} = DSUtils.modifySessionEntries(
      edit,
      CONST.DRINKS.KEYS.BEER,
      1,
      CONST.DRINKS.ACTIONS.ADD,
      ALL_DRINKS_TO_UNITS,
      UID,
      CONST.SESSION.ENTRY_SOURCE.PHONE,
      mintId,
    );
    expect(addedTs).toBe(START);
  });

  it('refuses an add past the max units and an unknown factor', () => {
    const unchanged = DSUtils.modifySessionEntries(
      liveV2(),
      CONST.DRINKS.KEYS.BEER,
      CONST.MAX_ALLOWED_UNITS + 1,
      CONST.DRINKS.ACTIONS.ADD,
      ALL_DRINKS_TO_UNITS,
      UID,
      CONST.SESSION.ENTRY_SOURCE.PHONE,
      mintId,
    );
    expect(unchanged.patch).toEqual({});
    expect(unchanged.addedTs).toBeUndefined();
    expect(
      DSUtils.modifySessionEntries(
        liveV2(),
        CONST.DRINKS.KEYS.BEER,
        1,
        CONST.DRINKS.ACTIONS.ADD,
        {...ALL_DRINKS_TO_UNITS, beer: 0},
        UID,
        CONST.SESSION.ENTRY_SOURCE.PHONE,
        mintId,
      ).patch,
    ).toEqual({});
  });

  it('tombstones the latest entry on a remove and keeps its key', () => {
    const {entries, patch} = DSUtils.modifySessionEntries(
      liveV2(),
      CONST.DRINKS.KEYS.BEER,
      1,
      CONST.DRINKS.ACTIONS.REMOVE,
      ALL_DRINKS_TO_UNITS,
      UID,
      CONST.SESSION.ENTRY_SOURCE.PHONE,
      mintId,
    );
    expect(Object.keys(patch)).toEqual(['newer']);
    expect(patch.newer.deleted).toBe(true);
    expect(patch.newer.edited_at).toEqual(expect.any(Number));
    expect(entries.older.count).toBe(2);
    expect(Object.keys(entries)).toHaveLength(3);
    expect(
      DSUtils.calculateTotalUnits({...liveV2(), entries}, ALL_DRINKS_TO_UNITS),
    ).toBe(3);
  });

  it('reduces an entry it does not empty and spans several entries', () => {
    const {entries, patch} = DSUtils.modifySessionEntries(
      liveV2(),
      CONST.DRINKS.KEYS.BEER,
      2,
      CONST.DRINKS.ACTIONS.REMOVE,
      ALL_DRINKS_TO_UNITS,
      UID,
      CONST.SESSION.ENTRY_SOURCE.PHONE,
      mintId,
    );
    expect(Object.keys(patch).sort()).toEqual(['newer', 'older']);
    expect(patch.newer.deleted).toBe(true);
    expect(patch.older.count).toBe(1);
    expect(patch.older.deleted).toBeUndefined();
    expect(
      DSUtils.calculateTotalUnits({...liveV2(), entries}, ALL_DRINKS_TO_UNITS),
    ).toBe(2);
  });

  it('removes nothing when there is nothing of that type, and ignores bad amounts', () => {
    expect(
      DSUtils.modifySessionEntries(
        liveV2(),
        CONST.DRINKS.KEYS.OTHER,
        1,
        CONST.DRINKS.ACTIONS.REMOVE,
        ALL_DRINKS_TO_UNITS,
        UID,
        CONST.SESSION.ENTRY_SOURCE.PHONE,
        mintId,
      ).patch,
    ).toEqual({});
    expect(
      DSUtils.modifySessionEntries(
        liveV2(),
        CONST.DRINKS.KEYS.BEER,
        0,
        CONST.DRINKS.ACTIONS.ADD,
        ALL_DRINKS_TO_UNITS,
        UID,
        CONST.SESSION.ENTRY_SOURCE.PHONE,
        mintId,
      ).patch,
    ).toEqual({});
  });
});

describe('precise entry deletes', () => {
  const UID = 'uid-owner';
  const START = 1_700_000_000_000;
  const NOW = START + 120_000;
  const entry = (ts: number, key: DrinkKey, count: number) => ({
    ts,
    key,
    count,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: ts,
  });
  const v2 = (entries: Record<string, ReturnType<typeof entry>>) =>
    ({
      id: 'v2',
      schema_version: CONST.SESSION.SCHEMA_VERSION,
      start_time: START,
      end_time: START,
      ongoing: true,
      type: CONST.SESSION.TYPES.LIVE,
      entries,
    }) as DrinkingSession;

  describe('selectEntriesForRemoval', () => {
    it('names the newest entry of the type and nothing else', () => {
      const session = v2({
        older: entry(START, 'beer', 1),
        newer: entry(START + 60_000, 'beer', 1),
        wine: entry(START + 90_000, 'wine', 1),
      });
      const patch = DSUtils.selectEntriesForRemoval(session, 'beer', 1, NOW);

      expect(Object.keys(patch)).toEqual(['newer']);
      expect(patch.newer).toMatchObject({deleted: true, edited_at: NOW});
    });

    it('keeps the id and reduces the count when it only partly eats an entry', () => {
      const session = v2({e1: entry(START, 'beer', 5)});
      const patch = DSUtils.selectEntriesForRemoval(session, 'beer', 2, NOW);

      expect(Object.keys(patch)).toEqual(['e1']);
      expect(patch.e1).toMatchObject({count: 3, edited_at: NOW});
      expect(patch.e1.deleted).toBeUndefined();
    });

    it('walks newest first across several entries until the amount is met', () => {
      const session = v2({
        a: entry(START, 'beer', 2),
        b: entry(START + 10_000, 'beer', 2),
        c: entry(START + 20_000, 'beer', 2),
      });
      const patch = DSUtils.selectEntriesForRemoval(session, 'beer', 3, NOW);

      expect(Object.keys(patch).sort()).toEqual(['b', 'c']);
      expect(patch.c).toMatchObject({deleted: true});
      expect(patch.b).toMatchObject({count: 1});
    });

    it('skips tombstones rather than removing them twice', () => {
      const session = v2({
        gone: {...entry(START + 60_000, 'beer', 1), deleted: true} as never,
        live: entry(START, 'beer', 1),
      });
      const patch = DSUtils.selectEntriesForRemoval(session, 'beer', 1, NOW);
      expect(Object.keys(patch)).toEqual(['live']);
    });

    it('returns nothing when there is no drink of that type left', () => {
      const session = v2({e1: entry(START, 'wine', 1)});
      expect(DSUtils.selectEntriesForRemoval(session, 'beer', 1, NOW)).toEqual(
        {},
      );
    });

    it('returns nothing for a non-positive amount', () => {
      const session = v2({e1: entry(START, 'beer', 1)});
      expect(DSUtils.selectEntriesForRemoval(session, 'beer', 0, NOW)).toEqual(
        {},
      );
    });
  });

  describe('removeSessionEntryById', () => {
    it('tombstones exactly the named entry, leaving its neighbours alone', () => {
      const session = v2({
        e1: entry(START, 'beer', 3),
        e2: entry(START + 60_000, 'beer', 1),
      });
      const patch = DSUtils.removeSessionEntryById(session, 'e1', NOW);

      // The OLDER entry goes, which "remove from latest" could never do.
      expect(Object.keys(patch)).toEqual(['e1']);
      expect(patch.e1).toMatchObject({deleted: true, edited_at: NOW, count: 3});
    });

    it('is a no-op on an entry that is already a tombstone', () => {
      const session = v2({
        e1: {...entry(START, 'beer', 1), deleted: true} as never,
      });
      expect(DSUtils.removeSessionEntryById(session, 'e1', NOW)).toEqual({});
    });

    it('is a no-op on an id the session does not have', () => {
      const session = v2({e1: entry(START, 'beer', 1)});
      expect(DSUtils.removeSessionEntryById(session, 'nope', NOW)).toEqual({});
    });

    it('is a no-op on a legacy session, which has no entry ids', () => {
      const legacy = {
        id: 'legacy',
        start_time: START,
        end_time: START,
        drinks: {[START]: {beer: 1}},
      } as DrinkingSession;
      expect(DSUtils.removeSessionEntryById(legacy, 'e1', NOW)).toEqual({});
    });
  });
});

describe('getUserDetailTooltipText', () => {
  beforeAll(async () => {
    Onyx.init({keys: ONYXKEYS});
    // eslint-disable-next-line rulesdir/prefer-actions-set-data -- seeds the cache the lookup reads, the way app open delivers it
    await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
      named: {profile: {display_name: 'Profile Name'}},
      unnamed: {profile: {display_name: ''}},
    });
    await waitForBatchedUpdates();
  });

  afterAll(() => Onyx.clear());

  it("prefers the display name from the user's cached profile", () => {
    expect(DSUtils.getUserDetailTooltipText('named', 'Avatar Name')).toBe(
      'Profile Name',
    );
  });

  it('uses the fallback name when the profile is not cached', () => {
    expect(DSUtils.getUserDetailTooltipText('stranger', 'Avatar Name')).toBe(
      'Avatar Name',
    );
  });

  it('uses the fallback name when the cached display name is empty', () => {
    expect(DSUtils.getUserDetailTooltipText('unnamed', 'Avatar Name')).toBe(
      'Avatar Name',
    );
  });

  it('returns an empty string when there is no name at all', () => {
    expect(DSUtils.getUserDetailTooltipText('stranger')).toBe('');
  });
});
