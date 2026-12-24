import {
  GENERAL_DRINK_ORDER,
  PICKER_DRINK_ORDER,
  getFirstDrinkKeys,
  getOnboardingPick,
  getSettingsPick,
  getUsualDrinksFromOnboarding,
  getUsualDrinksFromSettings,
  getUsualServing,
  normalizeUsualDrinks,
  putPickedFirst,
  togglePickedDrink,
} from '@libs/UsualDrinks';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import CONST from '@src/CONST';
import type {DrinkKey, UsualDrinks} from '@src/types/onyx';

const {KEYS} = CONST.DRINKS;
const DEFAULTS = CONST.DRINK_DEFAULTS;
const PICKED_AT = 1_700_000_000_000;
const NOW = PICKED_AT + 1_000_000;
const WINE_200 = {key: KEYS.WINE, volume_ml: 200, abv: 0.12};

function usual(overrides: Partial<UsualDrinks> = {}): UsualDrinks {
  return {order: [], order_at: PICKED_AT, servings: [], ...overrides};
}

/** An onboarding pick outside Czechia with these drinks tapped in turn. */
function picked(...drinkKeys: DrinkKey[]): UsualDrinksPick {
  return drinkKeys.reduce(togglePickedDrink, getOnboardingPick(undefined));
}

describe.each([
  ['GENERAL_DRINK_ORDER', GENERAL_DRINK_ORDER],
  ['PICKER_DRINK_ORDER', PICKER_DRINK_ORDER],
])('%s', (_name, order) => {
  it('names every drink type once', () => {
    expect([...order].sort()).toEqual(Object.values(KEYS).sort());
  });
});

describe('normalizeUsualDrinks', () => {
  it('passes a well-formed value through', () => {
    const stored = usual({order: [KEYS.WINE, KEYS.BEER], servings: [WINE_200]});
    expect(normalizeUsualDrinks(stored)).toEqual(stored);
  });

  it('is undefined for somebody who was never asked', () => {
    expect(normalizeUsualDrinks(undefined)).toBeUndefined();
    expect(normalizeUsualDrinks(null)).toBeUndefined();
    expect(normalizeUsualDrinks({})).toBeUndefined();
    expect(normalizeUsualDrinks({order_at: 0})).toBeUndefined();
  });

  it('is undefined for a value that is not an object', () => {
    expect(normalizeUsualDrinks('beer')).toBeUndefined();
    expect(normalizeUsualDrinks(7)).toBeUndefined();
    expect(normalizeUsualDrinks(true)).toBeUndefined();
  });

  it('reads the lists the database dropped as empty, so a skip stays a skip', () => {
    expect(normalizeUsualDrinks({order_at: PICKED_AT})).toEqual(usual());
  });

  it('keeps a serving saved without ever answering the order', () => {
    expect(normalizeUsualDrinks({order_at: 0, servings: [WINE_200]})).toEqual(
      usual({order_at: 0, servings: [WINE_200]}),
    );
  });

  it('drops unknown and repeated drinks and keeps the rest in order', () => {
    expect(
      normalizeUsualDrinks({
        order: ['wine', 'cider', 'beer', 'wine', null, 3, 'toString', 'other'],
        order_at: PICKED_AT,
      })?.order,
    ).toEqual([KEYS.WINE, KEYS.BEER, KEYS.OTHER]);
  });

  it('keeps all seven', () => {
    const order = [...GENERAL_DRINK_ORDER].reverse();
    expect(normalizeUsualDrinks(usual({order}))?.order).toEqual(order);
  });

  it('reads a list the database handed back as an object', () => {
    expect(
      normalizeUsualDrinks({
        order: Object.fromEntries([
          ['0', 'wine'],
          ['2', 'beer'],
        ]),
        order_at: PICKED_AT,
        servings: Object.fromEntries([['1', WINE_200]]),
      }),
    ).toEqual(usual({order: [KEYS.WINE, KEYS.BEER], servings: [WINE_200]}));
  });

  it('survives lists that are not lists', () => {
    expect(
      normalizeUsualDrinks({
        order: 'beer',
        order_at: PICKED_AT,
        servings: 500,
      }),
    ).toEqual(usual());
  });

  it('drops servings that could not be logged, one by one', () => {
    const servings = [
      null,
      'wine',
      {key: 'cider', volume_ml: 300, abv: 0.05},
      {key: 'beer', volume_ml: 0, abv: 0.05},
      {key: 'beer', volume_ml: -300, abv: 0.05},
      {key: 'beer', volume_ml: '300', abv: 0.05},
      {key: 'beer', volume_ml: Number.NaN, abv: 0.05},
      {key: 'beer', volume_ml: Number.POSITIVE_INFINITY, abv: 0.05},
      {key: 'beer', volume_ml: 300},
      {key: 'beer', volume_ml: 300, abv: 1.1},
      {key: 'beer', volume_ml: 300, abv: -0.1},
      {key: 'beer', volume_ml: 300, abv: Number.NaN},
      WINE_200,
      {key: 'other', volume_ml: 200, abv: 0},
    ];
    expect(
      normalizeUsualDrinks({order: ['beer'], order_at: PICKED_AT, servings}),
    ).toEqual(
      usual({
        order: [KEYS.BEER],
        servings: [WINE_200, {key: KEYS.OTHER, volume_ml: 200, abv: 0}],
      }),
    );
  });

  it('keeps the first of repeated servings and nothing it does not know', () => {
    expect(
      normalizeUsualDrinks({
        order_at: PICKED_AT,
        servings: [
          {...WINE_200, note: 'x'},
          {...WINE_200, volume_ml: 100},
        ],
      })?.servings,
    ).toEqual([WINE_200]);
  });

  it('reads an unusable time as never answered, and still uses the drinks', () => {
    for (const orderAt of [undefined, null, '5', Number.NaN, 1.5, -1]) {
      expect(
        normalizeUsualDrinks({order: ['beer'], order_at: orderAt}),
      ).toEqual(usual({order: [KEYS.BEER], order_at: 0}));
    }
  });
});

describe('getUsualServing', () => {
  it('is the saved serving of the drink, and nothing for the others', () => {
    const usualDrinks = usual({order: [KEYS.WINE], servings: [WINE_200]});
    expect(getUsualServing(usualDrinks, KEYS.WINE)).toEqual({
      ml: 200,
      abv: 0.12,
    });
    expect(getUsualServing(usualDrinks, KEYS.BEER)).toBeUndefined();
    expect(getUsualServing(undefined, KEYS.WINE)).toBeUndefined();
  });
});

describe('putPickedFirst', () => {
  it('moves the picked drinks to the front and leaves the rest as they were', () => {
    expect(
      putPickedFirst([KEYS.COCKTAIL, KEYS.WINE], GENERAL_DRINK_ORDER),
    ).toEqual([
      KEYS.COCKTAIL,
      KEYS.WINE,
      KEYS.BEER,
      KEYS.STRONG_SHOT,
      KEYS.WEAK_SHOT,
      KEYS.OTHER,
      KEYS.SMALL_BEER,
    ]);
    expect(putPickedFirst([], GENERAL_DRINK_ORDER)).toEqual(
      GENERAL_DRINK_ORDER,
    );
  });
});

describe('getFirstDrinkKeys', () => {
  it('is the picked drinks, at most four', () => {
    expect(getFirstDrinkKeys(usual({order: [KEYS.WINE]}))).toEqual([KEYS.WINE]);
    const order = [...GENERAL_DRINK_ORDER].reverse();
    expect(getFirstDrinkKeys(usual({order}))).toEqual(order.slice(0, 4));
  });

  it('is the first three of the general order without a pick or after a skip', () => {
    const general = [KEYS.BEER, KEYS.STRONG_SHOT, KEYS.WINE];
    expect(getFirstDrinkKeys(undefined)).toEqual(general);
    expect(getFirstDrinkKeys(usual())).toEqual(general);
  });
});

describe('getOnboardingPick', () => {
  it('starts with nothing picked', () => {
    expect(getOnboardingPick('CZ').order).toEqual([]);
  });

  it('offers the Czech pours in Czechia and Slovakia', () => {
    for (const countryCode of ['CZ', 'SK']) {
      expect(getOnboardingPick(countryCode).servings).toEqual({
        ...DEFAULTS,
        small_beer: {ml: 300, abv: DEFAULTS.small_beer.abv},
        wine: {ml: 200, abv: DEFAULTS.wine.abv},
      });
    }
  });

  it("offers the types' defaults everywhere else", () => {
    for (const countryCode of ['US', 'JP', '', 'constructor', undefined]) {
      expect(getOnboardingPick(countryCode).servings).toEqual(DEFAULTS);
    }
  });

  it('offers servings the steppers can reach', () => {
    const {servings} = getOnboardingPick('CZ');
    for (const key of GENERAL_DRINK_ORDER) {
      expect(CONST.DRINK_SERVING_STEPS[key].ml).toContain(servings[key].ml);
      expect(CONST.DRINK_SERVING_STEPS[key].abv).toContain(servings[key].abv);
    }
  });
});

describe('togglePickedDrink', () => {
  it('picks in the order of tapping, all seven too', () => {
    const order = [...GENERAL_DRINK_ORDER].reverse();
    expect(picked(...order).order).toEqual(order);
  });

  it('moves a drink that is unpicked and picked again to the end', () => {
    expect(picked(KEYS.WINE, KEYS.BEER, KEYS.WINE).order).toEqual([KEYS.BEER]);
    expect(picked(KEYS.WINE, KEYS.BEER, KEYS.WINE, KEYS.WINE).order).toEqual([
      KEYS.BEER,
      KEYS.WINE,
    ]);
  });

  it('leaves the pick it was given alone', () => {
    const pick = picked(KEYS.WINE);
    togglePickedDrink(pick, KEYS.BEER);
    expect(pick.order).toEqual([KEYS.WINE]);
  });
});

describe('getUsualDrinksFromOnboarding', () => {
  const FIRST_ANSWER = {usualDrinks: undefined, hasServings: true, now: NOW};

  it('saves the order and when it was answered', () => {
    expect(
      getUsualDrinksFromOnboarding(picked(KEYS.WINE, KEYS.BEER), FIRST_ANSWER),
    ).toEqual(usual({order: [KEYS.WINE, KEYS.BEER], order_at: NOW}));
  });

  it('saves a skip as an answered, empty order', () => {
    const saved = getUsualDrinksFromOnboarding(
      getOnboardingPick('CZ'),
      FIRST_ANSWER,
    );
    expect(saved).toEqual({order: [], order_at: NOW, servings: []});
    // What is left of it once the database has dropped the empty lists.
    expect(normalizeUsualDrinks({order_at: NOW})).toEqual(saved);
  });

  it('saves servings of picked drinks only, and only those unlike the default', () => {
    const pick: UsualDrinksPick = {
      order: [KEYS.BEER, KEYS.WINE],
      servings: {
        ...DEFAULTS,
        wine: {ml: 200, abv: 0.12},
        cocktail: {ml: 300, abv: 0.12},
      },
    };
    expect(getUsualDrinksFromOnboarding(pick, FIRST_ANSWER).servings).toEqual([
      WINE_200,
    ]);
  });

  it('saves the Czech pours of picked drinks without a touch', () => {
    const pick = [KEYS.SMALL_BEER, KEYS.BEER].reduce(
      togglePickedDrink,
      getOnboardingPick('CZ'),
    );
    expect(getUsualDrinksFromOnboarding(pick, FIRST_ANSWER).servings).toEqual([
      {key: KEYS.SMALL_BEER, volume_ml: 300, abv: 0.05},
    ]);
  });

  it('saves no serving that the picker did not show', () => {
    const pick = togglePickedDrink(getOnboardingPick('CZ'), KEYS.WINE);
    const hidden = {...FIRST_ANSWER, hasServings: false};
    expect(getUsualDrinksFromOnboarding(pick, hidden)).toEqual(
      usual({order: [KEYS.WINE], order_at: NOW}),
    );

    const stored = usual({servings: [{...WINE_200, volume_ml: 100}]});
    expect(
      getUsualDrinksFromOnboarding(pick, {...hidden, usualDrinks: stored})
        .servings,
    ).toEqual(stored.servings);
  });
});

describe('getSettingsPick', () => {
  it('opens on the saved pick, whatever is logged most', () => {
    const pick = getSettingsPick({
      usualDrinks: usual({
        order: [KEYS.WINE, KEYS.BEER],
        servings: [{...WINE_200, volume_ml: 100}],
      }),
      mostLoggedDrinkKeys: [KEYS.COCKTAIL],
      countryCode: 'CZ',
    });
    expect(pick.order).toEqual([KEYS.WINE, KEYS.BEER]);
    expect(pick.servings.wine).toEqual({ml: 100, abv: 0.12});
  });

  it('opens on what is logged most without a pick, after a skip too', () => {
    for (const usualDrinks of [undefined, usual()]) {
      expect(
        getSettingsPick({
          usualDrinks,
          mostLoggedDrinkKeys: [KEYS.COCKTAIL, KEYS.WINE],
          countryCode: undefined,
        }).order,
      ).toEqual([KEYS.COCKTAIL, KEYS.WINE]);
    }
  });

  it('shows a drink picked from the start at what the app offers for it now', () => {
    // No serving saved for wine means the default, not the local pour.
    const {servings} = getSettingsPick({
      usualDrinks: usual({order: [KEYS.WINE]}),
      mostLoggedDrinkKeys: [],
      countryCode: 'CZ',
    });
    expect(servings.wine).toEqual(DEFAULTS.wine);
    expect(servings.small_beer.ml).toBe(300);
  });

  it('shows a drink that only has a saved serving', () => {
    expect(
      getSettingsPick({
        usualDrinks: usual({order_at: 0, servings: [WINE_200]}),
        mostLoggedDrinkKeys: [KEYS.BEER],
        countryCode: undefined,
      }),
    ).toEqual({
      order: [KEYS.BEER, KEYS.WINE],
      servings: {...DEFAULTS, wine: {ml: 200, abv: 0.12}},
    });
  });
});

describe('getUsualDrinksFromSettings', () => {
  const open = (
    usualDrinks: UsualDrinks | undefined,
    mostLoggedDrinkKeys: DrinkKey[] = [],
  ) =>
    getSettingsPick({usualDrinks, mostLoggedDrinkKeys, countryCode: undefined});
  const withWine200 = (pick: UsualDrinksPick): UsualDrinksPick => ({
    ...pick,
    servings: {...pick.servings, wine: {ml: 200, abv: 0.12}},
  });

  it('stamps a changed order with the time', () => {
    const usualDrinks = usual({order: [KEYS.WINE]});
    const startingPick = open(usualDrinks);
    expect(
      getUsualDrinksFromSettings(togglePickedDrink(startingPick, KEYS.BEER), {
        usualDrinks,
        startingPick,
        hasServings: true,
        now: NOW,
      }),
    ).toEqual(usual({order: [KEYS.WINE, KEYS.BEER], order_at: NOW}));
  });

  it('counts the same drinks in another order as changed', () => {
    const usualDrinks = usual({order: [KEYS.WINE, KEYS.BEER]});
    const startingPick = open(usualDrinks);
    expect(
      getUsualDrinksFromSettings(
        {...startingPick, order: [KEYS.BEER, KEYS.WINE]},
        {usualDrinks, startingPick, hasServings: true, now: NOW},
      ),
    ).toEqual(usual({order: [KEYS.BEER, KEYS.WINE], order_at: NOW}));
  });

  it('keeps the order and its time when only a serving changed', () => {
    const usualDrinks = usual({order: [KEYS.WINE, KEYS.BEER]});
    const startingPick = open(usualDrinks);
    expect(
      getUsualDrinksFromSettings(withWine200(startingPick), {
        usualDrinks,
        startingPick,
        hasServings: true,
        now: NOW,
      }),
    ).toEqual({...usualDrinks, servings: [WINE_200]});
  });

  it('does not make a pick of what is logged most when only a serving changed', () => {
    const startingPick = open(undefined, [KEYS.BEER, KEYS.WINE]);
    expect(
      getUsualDrinksFromSettings(withWine200(startingPick), {
        usualDrinks: undefined,
        startingPick,
        hasServings: true,
        now: NOW,
      }),
    ).toEqual({order: [], order_at: 0, servings: [WINE_200]});
  });

  it('leaves a skip a skip when only a serving changed', () => {
    const startingPick = open(usual(), [KEYS.WINE]);
    expect(
      getUsualDrinksFromSettings(withWine200(startingPick), {
        usualDrinks: usual(),
        startingPick,
        hasServings: true,
        now: NOW,
      }),
    ).toEqual(usual({servings: [WINE_200]}));
  });

  it('makes a pick of what is logged most once its order is changed', () => {
    const startingPick = open(undefined, [KEYS.BEER, KEYS.WINE]);
    expect(
      getUsualDrinksFromSettings(togglePickedDrink(startingPick, KEYS.BEER), {
        usualDrinks: undefined,
        startingPick,
        hasServings: true,
        now: NOW,
      }),
    ).toEqual(usual({order: [KEYS.WINE], order_at: NOW}));
  });

  it('clears the pick and its servings when everything is unpicked', () => {
    const usualDrinks = usual({order: [KEYS.WINE], servings: [WINE_200]});
    const startingPick = open(usualDrinks);
    expect(
      getUsualDrinksFromSettings(togglePickedDrink(startingPick, KEYS.WINE), {
        usualDrinks,
        startingPick,
        hasServings: true,
        now: NOW,
      }),
    ).toEqual(usual({order_at: NOW}));
  });

  it('drops a serving that was put back to the default', () => {
    const usualDrinks = usual({order: [KEYS.WINE], servings: [WINE_200]});
    const startingPick = open(usualDrinks);
    expect(
      getUsualDrinksFromSettings(
        {...startingPick, servings: DEFAULTS},
        {usualDrinks, startingPick, hasServings: true, now: NOW},
      ),
    ).toEqual(usual({order: [KEYS.WINE]}));
  });

  describe('when another device saved a pick while the screen was open', () => {
    const startingPick = open(usual({order: [KEYS.BEER]}));
    const BEER_330 = {key: KEYS.BEER, volume_ml: 330, abv: 0.05};
    const stored = usual({
      order: [KEYS.WINE, KEYS.BEER],
      order_at: NOW - 1,
      servings: [WINE_200, BEER_330],
    });
    const saveOver = (pick: UsualDrinksPick) =>
      getUsualDrinksFromSettings(pick, {
        usualDrinks: stored,
        startingPick,
        hasServings: true,
        now: NOW,
      });

    it('saves that one as it is when nothing changed here', () => {
      const saved = saveOver(startingPick);
      expect({...saved, servings: new Set(saved.servings)}).toEqual({
        ...stored,
        servings: new Set(stored.servings),
      });
    });

    it('changes only the serving that was stepped here', () => {
      const saved = saveOver({
        ...startingPick,
        servings: {...startingPick.servings, beer: {ml: 400, abv: 0.05}},
      });
      expect(saved.order).toEqual(stored.order);
      expect(saved.order_at).toBe(stored.order_at);
      expect(new Set(saved.servings)).toEqual(
        new Set([WINE_200, {...BEER_330, volume_ml: 400}]),
      );
    });

    it('takes the order from here once it changed, with the servings seen here', () => {
      const saved = saveOver(togglePickedDrink(startingPick, KEYS.WINE));
      // Wine was picked here at its default. Beer wasn't touched here.
      expect(saved).toEqual({
        order: [KEYS.BEER, KEYS.WINE],
        order_at: NOW,
        servings: [BEER_330],
      });
    });
  });

  it('leaves the saved servings alone while the picker shows none', () => {
    const usualDrinks = usual({order: [KEYS.WINE], servings: [WINE_200]});
    const startingPick = open(usualDrinks);
    // Small beer comes with a Czech pour that nobody could have seen.
    const pick = [KEYS.WINE, KEYS.SMALL_BEER].reduce(
      togglePickedDrink,
      startingPick,
    );
    expect(
      getUsualDrinksFromSettings(pick, {
        usualDrinks,
        startingPick,
        hasServings: false,
        now: NOW,
      }),
    ).toEqual({order: [KEYS.SMALL_BEER], order_at: NOW, servings: [WINE_200]});
  });
});
