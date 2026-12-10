/**
 * What the capture bar's buttons log (`@libs/SessionCapture`).
 *
 * Three promises are pinned down here, because they are what makes a button
 * predictable: the usual drinks do not move while a session runs, "same again"
 * follows the latest drink by its own time rather than by when it was typed
 * in, and a type's button repeats the serving last had of that type tonight.
 */
import {
  buildDrinkProfile,
  rankDrinkKeys,
  rankQuickAdd,
} from '@libs/DrinkRanking';
import {
  USUAL_DRINK_COUNT,
  getLatestEntry,
  getMinutesBeforeLogged,
  getQuickAddServing,
  getSameAgainDrink,
  getServingChoices,
  getServingLabelParams,
  getServingOverrides,
  getTimeBeforeLogged,
  getUsualDrinkKeys,
} from '@libs/SessionCapture';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const UID = 'uid-A';
// 2023-11-14 20:00 UTC, so the Prague wall clock is 21:00.
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const MINUTE = 60_000;
const DAY = 86_400_000;

function drinkEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: overrides.ts ?? START,
    ...overrides,
  };
}

function session(
  entries: Record<string, SessionEntry>,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id: '-Nsession1',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    entries,
    ...overrides,
  };
}

/** Finished sessions of someone who mostly drinks wine, then cocktails. */
function wineDrinkerHistory(): DrinkingSessionList {
  const history: DrinkingSessionList = {};
  for (let day = 1; day <= 6; day++) {
    const start = START - day * DAY;
    history[`past-${day}`] = session(
      {
        a: drinkEntry({key: 'wine', count: 3, ts: start}),
        b: drinkEntry({key: 'cocktail', count: 1, ts: start + MINUTE}),
      },
      {id: `past-${day}`, start_time: start, end_time: start, ongoing: false},
    );
  }
  return history;
}

describe('getUsualDrinkKeys', () => {
  it("is the top of the user's own order", () => {
    const profile = buildDrinkProfile(wineDrinkerHistory());
    const live = session({});

    const usual = getUsualDrinkKeys(profile, live);

    expect(usual).toHaveLength(USUAL_DRINK_COUNT);
    expect(usual).toEqual(
      rankDrinkKeys(profile, live).slice(0, USUAL_DRINK_COUNT),
    );
    expect(usual.slice(0, 2)).toEqual(['wine', 'cocktail']);
  });

  it('does not move when a drink is logged in the session', () => {
    const profile = buildDrinkProfile(wineDrinkerHistory());
    const before = getUsualDrinkKeys(profile, session({}));
    const afterShots = session({
      a: drinkEntry({key: 'weak_shot', ts: START + MINUTE}),
      b: drinkEntry({key: 'weak_shot', ts: START + 2 * MINUTE}),
    });

    expect(getUsualDrinkKeys(profile, afterShots)).toEqual(before);
    // The quick-add order the Home card uses does move, which is why the
    // capture bar is not built on it.
    expect(rankQuickAdd(profile, afterShots).at(0)).toBe('weak_shot');
  });
});

describe('getLatestEntry', () => {
  it('is undefined for a session with no drinks', () => {
    expect(getLatestEntry(session({}))).toBeUndefined();
    expect(getLatestEntry(undefined)).toBeUndefined();
  });

  it('picks the newest drink time', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START}),
      b: drinkEntry({key: 'wine', ts: START + 10 * MINUTE}),
      c: drinkEntry({key: 'beer', ts: START + 5 * MINUTE}),
    });

    expect(getLatestEntry(live)?.id).toBe('b');
  });

  it('does not let a drink added for earlier become the latest', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START + 60 * MINUTE}),
      // Typed in last, but drunk half an hour before the beer.
      b: drinkEntry({
        key: 'wine',
        ts: START + 30 * MINUTE,
        created_at: START + 61 * MINUTE,
      }),
    });

    expect(getLatestEntry(live)?.id).toBe('a');
  });

  it('orders drinks at one time by when they were logged, then by id', () => {
    // A session entered after the fact: every drink sits on the start time.
    const past = session(
      {
        b: drinkEntry({key: 'wine', ts: START, created_at: START + 2 * DAY}),
        a: drinkEntry({
          key: 'beer',
          ts: START,
          created_at: START + 2 * DAY + MINUTE,
        }),
      },
      {ongoing: false, type: CONST.SESSION.TYPES.EDIT},
    );
    expect(getLatestEntry(past)?.id).toBe('a');

    const sameMoment = session({
      a: drinkEntry({key: 'beer'}),
      b: drinkEntry({key: 'wine'}),
    });
    expect(getLatestEntry(sameMoment)?.id).toBe('b');
  });

  it('can be asked for one drink type', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START}),
      b: drinkEntry({key: 'wine', ts: START + 10 * MINUTE}),
    });

    expect(getLatestEntry(live, 'beer')?.id).toBe('a');
    expect(getLatestEntry(live, 'cocktail')).toBeUndefined();
  });

  it('skips a removed drink', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START}),
      b: drinkEntry({key: 'wine', ts: START + 10 * MINUTE, deleted: true}),
    });

    expect(getLatestEntry(live)?.id).toBe('a');
  });
});

describe('getQuickAddServing', () => {
  it("is the type's default before the first drink of that type", () => {
    expect(getQuickAddServing(session({}), 'beer')).toEqual(
      CONST.DRINK_DEFAULTS.beer,
    );
  });

  it('repeats the serving of the latest drink of that type', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START}),
      b: drinkEntry({
        key: 'beer',
        ts: START + 10 * MINUTE,
        volume_ml: 500,
        abv: 0.07,
      }),
      // A different type in between changes nothing for beer.
      c: drinkEntry({key: 'wine', ts: START + 20 * MINUTE, volume_ml: 200}),
    });

    expect(getQuickAddServing(live, 'beer')).toEqual({ml: 500, abv: 0.07});
    expect(getQuickAddServing(live, 'wine')).toEqual({ml: 200, abv: 0.12});
    expect(getQuickAddServing(live, 'cocktail')).toEqual(
      CONST.DRINK_DEFAULTS.cocktail,
    );
  });

  it('goes back to the default once the latest of the type is a default', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START, volume_ml: 500, abv: 0.07}),
      b: drinkEntry({key: 'beer', ts: START + 10 * MINUTE}),
    });

    expect(getQuickAddServing(live, 'beer')).toEqual(CONST.DRINK_DEFAULTS.beer);
  });
});

describe('getSameAgainDrink', () => {
  const usual = ['beer', 'strong_shot', 'wine', 'small_beer'] as const;

  it('offers the first usual at its default while there is nothing to repeat', () => {
    expect(getSameAgainDrink(session({}), usual)).toEqual({
      drinkKey: 'beer',
      serving: CONST.DRINK_DEFAULTS.beer,
      isRepeat: false,
    });
  });

  it('repeats the latest drink with its serving, usual or not', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START}),
      b: drinkEntry({
        key: 'cocktail',
        ts: START + 10 * MINUTE,
        volume_ml: 300,
        abv: 0.12,
      }),
    });

    expect(getSameAgainDrink(live, usual)).toEqual({
      drinkKey: 'cocktail',
      serving: {ml: 300, abv: 0.12},
      isRepeat: true,
    });
  });

  it('follows the drink time, so a drink added for earlier is not repeated', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START + 60 * MINUTE}),
      b: drinkEntry({
        key: 'wine',
        ts: START + 30 * MINUTE,
        created_at: START + 61 * MINUTE,
      }),
    });

    expect(getSameAgainDrink(live, usual)?.drinkKey).toBe('beer');
  });

  it('has nothing to offer without drinks or usuals', () => {
    expect(getSameAgainDrink(session({}), [])).toBeUndefined();
  });
});

describe('getServingOverrides', () => {
  it("stamps nothing for the type's default serving", () => {
    expect(getServingOverrides('beer', {...CONST.DRINK_DEFAULTS.beer})).toEqual(
      {},
    );
    expect(getServingOverrides('beer', undefined)).toEqual({});
  });

  it('stamps a serving that differs from the default', () => {
    expect(getServingOverrides('beer', {ml: 500, abv: 0.07})).toEqual({
      volume_ml: 500,
      abv: 0.07,
    });
    expect(getServingOverrides('beer', {ml: 400, abv: 0.05})).toEqual({
      volume_ml: 400,
      abv: 0.05,
    });
  });
});

describe('getServingLabelParams', () => {
  it('turns the stored fraction into percent', () => {
    expect(getServingLabelParams({ml: 500, abv: 0.07})).toEqual({
      ml: 500,
      abv: 7,
    });
    expect(getServingLabelParams({ml: 330, abv: 0.045})).toEqual({
      ml: 330,
      abv: 4.5,
    });
  });
});

describe('getServingChoices', () => {
  it('offers the presets of the drink type, the default first', () => {
    expect(getServingChoices(drinkEntry())).toEqual([
      ...CONST.DRINK_PRESETS.beer,
    ]);
  });

  it('puts a serving no preset matches in front, so the drink stays itself', () => {
    const choices = getServingChoices(drinkEntry({volume_ml: 440, abv: 0.062}));
    expect(choices.at(0)).toEqual({ml: 440, abv: 0.062});
    expect(choices).toHaveLength(CONST.DRINK_PRESETS.beer.length + 1);
  });

  it('does not repeat a preset the drink already is', () => {
    const preset = CONST.DRINK_PRESETS.beer[2];
    expect(
      getServingChoices(drinkEntry({volume_ml: preset.ml, abv: preset.abv})),
    ).toHaveLength(CONST.DRINK_PRESETS.beer.length);
  });
});

describe('getMinutesBeforeLogged and getTimeBeforeLogged', () => {
  it('reads a drink logged as it was had as 0 minutes', () => {
    expect(getMinutesBeforeLogged({ts: START, created_at: START + 4})).toBe(0);
  });

  it('reads a retro-added drink to the minute, despite the stamps drifting', () => {
    expect(
      getMinutesBeforeLogged({
        ts: START - 30 * MINUTE - 7,
        created_at: START,
      }),
    ).toBe(30);
  });

  it('places a drink a number of minutes before it was logged', () => {
    const moved = getTimeBeforeLogged({created_at: START}, 15);
    expect(moved).toBe(START - 15 * MINUTE);
    expect(getMinutesBeforeLogged({ts: moved, created_at: START})).toBe(15);
  });
});
