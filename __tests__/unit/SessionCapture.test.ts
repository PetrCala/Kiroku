/**
 * What the session screen's add controls log (`@libs/SessionCapture`).
 *
 * Three promises are pinned down here, because they are what makes the Add
 * button predictable: the wheel starts on the latest drink by its own time
 * rather than by when it was typed in, a type comes back with the serving
 * last had of it, and a stepper moves one step at a time without leaving the
 * values the type offers.
 */
import {
  getLatestEntry,
  getMinutesBeforeLogged,
  getNextServingStep,
  getQuickAddServing,
  getServingChoices,
  getServingLabelParams,
  getServingOverrides,
  getServingSteps,
  getStartingDrinkKey,
  getTimeBeforeLogged,
  stepServing,
} from '@libs/SessionCapture';
import {getDrinkServings, getEntryServing} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, UsualDrinks} from '@src/types/onyx';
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

describe('a drink from somebody else’s round', () => {
  const poured = drinkEntry({
    ts: START + MINUTE,
    key: 'wine',
    volume_ml: 300,
    poured_by: 'uid-B',
  });

  it('leaves the wheel and the serving on what the user had themself', () => {
    const beer = drinkEntry({volume_ml: 300});
    const evening = session({
      beer,
      poured,
      pouredBeer: drinkEntry({
        ts: START + 2 * MINUTE,
        volume_ml: 400,
        poured_by: 'uid-B',
      }),
    });
    expect(getLatestEntry(evening)?.id).toBe('beer');
    expect(getStartingDrinkKey(evening, ['wine'])).toBe('beer');
    expect(getQuickAddServing(evening, 'beer')?.ml).toBe(300);
  });

  it('is no drink of theirs to start from when it’s the only one', () => {
    const evening = session({poured});
    expect(getStartingDrinkKey(evening, ['beer'])).toBe('beer');
    expect(getQuickAddServing(evening, 'wine')).toEqual(
      getQuickAddServing(null, 'wine'),
    );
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

  it('starts from an earlier night until the type is had tonight', () => {
    const lastWeek = {ml: 40, abv: 0.35};
    expect(getQuickAddServing(session({}), 'strong_shot', lastWeek)).toEqual(
      lastWeek,
    );

    const live = session({a: drinkEntry({key: 'strong_shot'})});
    expect(getQuickAddServing(live, 'strong_shot', lastWeek)).toEqual(
      CONST.DRINK_DEFAULTS.strong_shot,
    );
  });
});

describe('getQuickAddServing with usual servings', () => {
  const usualDrinks: UsualDrinks = {
    order: ['wine', 'beer'],
    order_at: START,
    servings: [
      {key: 'wine', volume_ml: 200, abv: 0.12},
      {key: 'small_beer', volume_ml: 300, abv: 0.05},
    ],
  };

  it("is the usual serving before the session's first drink of the type", () => {
    const live = session({a: drinkEntry({key: 'beer', ts: START})});

    expect(getQuickAddServing(live, 'wine', undefined, usualDrinks)).toEqual({
      ml: 200,
      abv: 0.12,
    });
    // Home asks before there is a session.
    expect(
      getQuickAddServing(undefined, 'wine', undefined, usualDrinks),
    ).toEqual({
      ml: 200,
      abv: 0.12,
    });
  });

  it('gives way to the serving of an earlier night', () => {
    const lastWeek = {ml: 100, abv: 0.12};
    expect(
      getQuickAddServing(session({}), 'wine', lastWeek, usualDrinks),
    ).toEqual(lastWeek);
  });

  it("is the type's default for a drink without one", () => {
    expect(
      getQuickAddServing(undefined, 'beer', undefined, usualDrinks),
    ).toEqual(CONST.DRINK_DEFAULTS.beer);
  });

  it('gives way to the latest drink of the type, a default one too', () => {
    const live = session({
      a: drinkEntry({key: 'wine', ts: START, volume_ml: 100, abv: 0.14}),
      b: drinkEntry({key: 'small_beer', ts: START}),
    });

    expect(getQuickAddServing(live, 'wine', undefined, usualDrinks)).toEqual({
      ml: 100,
      abv: 0.14,
    });
    expect(
      getQuickAddServing(live, 'small_beer', undefined, usualDrinks),
    ).toEqual(CONST.DRINK_DEFAULTS.small_beer);
  });

  it('is stamped on the drink that is logged', () => {
    expect(
      getServingOverrides(
        'small_beer',
        getQuickAddServing(undefined, 'small_beer', undefined, usualDrinks),
      ),
    ).toEqual({volume_ml: 300, abv: 0.05});
  });

  it('never applies to a drink already logged', () => {
    // A drink without a serving is one of the type's default, for good.
    expect(getEntryServing(drinkEntry({key: 'wine'}))).toEqual(
      CONST.DRINK_DEFAULTS.wine,
    );
  });
});

describe('getStartingDrinkKey', () => {
  const ranked = ['beer', 'strong_shot', 'wine', 'small_beer'] as const;

  it("starts at the top of the user's order while there is nothing to repeat", () => {
    expect(getStartingDrinkKey(session({}), ranked)).toBe('beer');
  });

  it('starts on the latest drink, wherever it is in the order', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START}),
      b: drinkEntry({key: 'cocktail', ts: START + 10 * MINUTE}),
    });

    expect(getStartingDrinkKey(live, ranked)).toBe('cocktail');
  });

  it('follows the drink time, so a drink added for earlier is not the latest', () => {
    const live = session({
      a: drinkEntry({key: 'beer', ts: START + 60 * MINUTE}),
      b: drinkEntry({
        key: 'wine',
        ts: START + 30 * MINUTE,
        created_at: START + 61 * MINUTE,
      }),
    });

    expect(getStartingDrinkKey(live, ranked)).toBe('beer');
  });

  it('has nothing to start on without drinks or an order', () => {
    expect(getStartingDrinkKey(session({}), [])).toBeUndefined();
  });
});

describe('serving steps', () => {
  const drinkKeys = Object.keys(CONST.DRINK_DEFAULTS) as DrinkKey[];

  it('lists every type smallest first, with no value twice', () => {
    for (const drinkKey of drinkKeys) {
      for (const dimension of ['ml', 'abv'] as const) {
        const steps = getServingSteps(drinkKey, dimension);
        expect(steps.length).toBeGreaterThan(1);
        expect([...steps]).toEqual([...new Set(steps)].sort((a, b) => a - b));
      }
    }
  });

  it('reaches every preset of a type, its default included', () => {
    for (const drinkKey of drinkKeys) {
      for (const preset of getDrinkServings(drinkKey)) {
        expect(getServingSteps(drinkKey, 'ml')).toContain(preset.ml);
        expect(getServingSteps(drinkKey, 'abv')).toContain(preset.abv);
      }
    }
  });

  it('holds every strength as tenths of a percent over 1000', () => {
    // Servings are compared with ===, and 4.5 / 100 is another double.
    for (const drinkKey of drinkKeys) {
      for (const strength of getServingSteps(drinkKey, 'abv')) {
        expect(strength).toBe(Math.round(strength * 1000) / 1000);
      }
    }
  });

  it('stays within what a typed value may be', () => {
    for (const drinkKey of drinkKeys) {
      for (const dimension of ['ml', 'abv'] as const) {
        const {min, max} = CONST.DRINK_SERVING_LIMITS[dimension];
        for (const step of getServingSteps(drinkKey, dimension)) {
          expect(step).toBeGreaterThanOrEqual(min);
          expect(step).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it('goes by half a percent for beer and by five for shots', () => {
    expect(getServingSteps('beer', 'abv').slice(8, 12)).toEqual([
      0.04, 0.045, 0.05, 0.055,
    ]);
    expect(getServingSteps('weak_shot', 'abv').slice(2, 6)).toEqual([
      0.2, 0.25, 0.3, 0.35,
    ]);
    // Wine goes on in whole percents where fortified wine starts.
    expect(getServingSteps('wine', 'abv').slice(19, 23)).toEqual([
      0.145, 0.15, 0.16, 0.17,
    ]);
  });

  it('moves one step and leaves the other dimension alone', () => {
    const beer = {ml: 500, abv: 0.05};

    expect(stepServing('beer', beer, 'ml', -1)).toEqual({ml: 400, abv: 0.05});
    expect(stepServing('beer', beer, 'abv', 1)).toEqual({ml: 500, abv: 0.055});
    expect(stepServing('beer', beer, 'abv', -1)).toEqual({ml: 500, abv: 0.045});
  });

  it('stops at the common small pour on the way both up and down', () => {
    const at = (ml: number) => ({ml, abv: 0.05});

    expect(stepServing('small_beer', at(330), 'ml', -1)).toEqual(at(300));
    expect(stepServing('small_beer', at(250), 'ml', 1)).toEqual(at(300));
    expect(stepServing('small_beer', at(300), 'ml', 1)).toEqual(at(330));
  });

  it('stops at the ends', () => {
    const largest = {ml: 1000, abv: 0.15};
    const smallest = {ml: 300, abv: 0};

    expect(getNextServingStep('beer', largest, 'ml', 1)).toBeUndefined();
    expect(getNextServingStep('beer', largest, 'abv', 1)).toBeUndefined();
    expect(getNextServingStep('beer', smallest, 'ml', -1)).toBeUndefined();
    expect(getNextServingStep('beer', smallest, 'abv', -1)).toBeUndefined();
    expect(stepServing('beer', largest, 'ml', 1)).toEqual(largest);
  });

  it('takes a value between two steps to the nearest one that way', () => {
    // 450 ml of 4.4% is no step of beer: typed on the number pad, say.
    const odd = {ml: 450, abv: 0.044};

    expect(stepServing('beer', odd, 'ml', 1).ml).toBe(500);
    expect(stepServing('beer', odd, 'ml', -1).ml).toBe(400);
    expect(stepServing('beer', odd, 'abv', 1).abv).toBe(0.045);
    expect(stepServing('beer', odd, 'abv', -1).abv).toBe(0.04);
  });

  it('brings a value outside the steps back to them', () => {
    expect(stepServing('beer', {ml: 1500, abv: 0.05}, 'ml', -1).ml).toBe(1000);
    expect(
      getNextServingStep('beer', {ml: 1500, abv: 0.05}, 'ml', 1),
    ).toBeUndefined();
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
  const presets = [...CONST.DRINK_PRESETS.beer];

  it('offers the presets of the drink type, the default first', () => {
    expect(getServingChoices(drinkEntry())).toEqual({
      presets,
      current: presets.at(0),
      isCustom: false,
    });
  });

  it('keeps a serving no preset matches apart from them', () => {
    expect(getServingChoices(drinkEntry({volume_ml: 440, abv: 0.062}))).toEqual(
      {presets, current: {ml: 440, abv: 0.062}, isCustom: true},
    );
  });

  it('takes a drink for a preset only when both its values match', () => {
    const {ml, abv} = CONST.DRINK_PRESETS.beer[2];
    expect(getServingChoices(drinkEntry({volume_ml: ml, abv})).isCustom).toBe(
      false,
    );
    expect(
      getServingChoices(drinkEntry({volume_ml: ml, abv: 0.044})).isCustom,
    ).toBe(true);
  });

  it('has four presets for every drink type, as many as the row has room for', () => {
    for (const drinkPresets of Object.values(CONST.DRINK_PRESETS)) {
      expect(drinkPresets).toHaveLength(4);
    }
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
