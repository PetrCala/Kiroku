/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */
import {getBarPart, getCard, getPairCards} from '@libs/GroupStatistics';
import type {CardFigure} from '@libs/GroupStatistics';
import {
  compareWindows,
  summarizeWindow,
  toDayNumber,
} from '@libs/Statistics/ledger';
import CONST from '@src/CONST';
import type {GroupStatisticsPerson} from '@src/types/onyx';
import {
  LIMITS,
  makeHistory,
  makeLedger,
  windowOf,
} from '../../../utils/ledgerSessions';
import {buildGroup, KUBA, ME, TERKA} from '../../../utils/groupFixtures';
import {
  beers,
  buildGroupStatistics,
  cardOf,
  drinker,
  everyDay,
  look,
  rowOf,
  UNITS,
} from '../../../utils/groupStatisticsFixtures';
import type {LookOptions} from '../../../utils/groupStatisticsFixtures';

const FIGURES = [
  'freeDays',
  'units',
  'unitsPerDay',
  'sessions',
  'drinks',
] as const satisfies readonly CardFigure[];

const alone = (
  person: GroupStatisticsPerson,
  rest: {since?: string; until?: string} = {},
) => buildGroupStatistics({people: {[ME]: person}, ...rest});

describe('the figures of a period', () => {
  const statistics = alone({
    shares: 'amounts',
    days: {
      '2026-10-31': beers(7),
      '2026-11-07': beers(4),
      '2026-11-24': beers(2),
      // After the 24th, so not part of what December is compared with.
      '2026-11-25': beers(20),
      '2026-12-01': {sessions: 2, drinks: {beer: 3, wine: 2}},
      '2026-12-24': {sessions: 1, drinks: {small_beer: 5, strong_shot: 1}},
    },
  });

  it('are those of its days that are over, next to as many days before', () => {
    expect(rowOf(statistics, 'freeDays')).toEqual({
      state: 'figure',
      value: 22,
      outOf: 24,
      since: undefined,
      before: {value: 22, outOf: 24},
    });
    // 3 + 2 * 1.1 and 5 * 0.6 + 1
    expect(rowOf(statistics, 'units')).toMatchObject({
      value: 9.2,
      before: {value: 6},
    });
    expect(rowOf(statistics, 'sessions')).toMatchObject({
      value: 3,
      before: {value: 2},
    });
    expect(rowOf(statistics, 'unitsPerDay')).toMatchObject({
      value: 4.6,
      before: {value: 3},
    });
  });

  it('are those of all its days once it is over', () => {
    expect(rowOf(statistics, 'units', {offset: -1})).toMatchObject({
      value: 26,
      before: {value: 7},
    });
    expect(rowOf(statistics, 'freeDays', {offset: -1})).toMatchObject({
      value: 27,
      outOf: 30,
      before: {value: 30, outOf: 31},
    });
  });

  it('say what somebody drank most, small and large together', () => {
    const row = rowOf(statistics, 'drinks');
    expect(row?.state).toBe('kinds');
    // Of 11 drinks: 8 beers of both sizes, 2 wines and a shot.
    expect(row).toMatchObject({
      kinds: [
        {kind: 'beer', share: 0.727273},
        {kind: 'wine', share: 0.181818},
        {kind: 'shot', share: 0.090909},
      ],
    });
  });

  it('put weak and strong shots together, and a drink they do not know under other', () => {
    const drinks = {weak_shot: 1, strong_shot: 1, cocktail: 2, cider: 2};
    expect(
      rowOf(
        alone({
          shares: 'amounts',
          days: {'2026-12-01': {sessions: 1, drinks}},
        }),
        'drinks',
      ),
    ).toMatchObject({
      kinds: [{kind: 'cocktail'}, {kind: 'shot'}, {kind: 'other'}],
    });
  });

  it('do not pile up the noise of fractions', () => {
    // A tenth added thirty times is 2.9999999999999996.
    const days = Object.fromEntries(
      Object.keys(everyDay('2026-11-01', '2026-11-30')).map(day => [
        day,
        {sessions: 1, drinks: {weak_shot: 0.1, beer: 0.1}},
      ]),
    );
    const tenths = alone({shares: 'amounts', days});
    const drinksToUnits = {beer: 0.1, weak_shot: 0.7};
    expect(rowOf(tenths, 'units', {offset: -1, drinksToUnits})).toMatchObject({
      value: 2.4,
    });
    expect(
      rowOf(tenths, 'unitsPerDay', {offset: -1, drinksToUnits}),
    ).toMatchObject({value: 0.08});
  });

  describe('go by the units of the user', () => {
    const units = (drinksToUnits: LookOptions['drinksToUnits']) =>
      rowOf(statistics, 'units', {drinksToUnits});

    it('where a kind of drink can be worth nothing, or be missing', () => {
      expect(units({...UNITS, beer: 0})).toMatchObject({value: 6.2});
      expect(units({beer: 2})).toMatchObject({value: 6});
    });

    it('and a day with drinks stays one, whatever they are worth', () => {
      expect(units({})).toMatchObject({state: 'figure', value: 0});
      const worthless = {drinksToUnits: {}};
      expect(rowOf(statistics, 'freeDays', worthless)).toMatchObject({
        value: 22,
      });
      expect(rowOf(statistics, 'unitsPerDay', worthless)).toMatchObject({
        value: 0,
      });
    });
  });
});

describe('what a row says instead of a figure', () => {
  const states = (person: GroupStatisticsPerson, options?: LookOptions) =>
    FIGURES.map(figure => rowOf(alone(person), figure, options)?.state);
  const all = (state: string) => FIGURES.map(() => state);

  it('is the month screen for who only compares months, in every period', () => {
    (['week', 'month', 'halfYear', 'year'] as const).forEach(kind => {
      expect(states({shares: 'month'}, {kind})).toEqual(all('monthOnly'));
    });
    expect(states({shares: 'month'}, {offset: -1})).toEqual(all('monthOnly'));
  });

  it('is only days for who shows no more, before anything else', () => {
    const [, ...others] = FIGURES;
    const onlyDays = others.map(() => 'daysOnly');
    const days = {'2026-12-01': true} as const;
    expect(states({shares: 'days', days})).toEqual(['figure', ...onlyDays]);
    expect(states({shares: 'days', days: {}})).toEqual([
      'nothingLogged',
      ...onlyDays,
    ]);
  });

  it('is nothing logged after a while without a drink', () => {
    // December, and 31 days before it: from 31 October on.
    expect(states(drinker({'2026-10-30': 3}))).toEqual(all('nothingLogged'));
    expect(states(drinker({'2026-10-31': 3}))).toEqual([
      'figure',
      'figure',
      'noDrinks',
      'figure',
      'noDrinks',
    ]);
    expect(rowOf(alone(drinker({'2026-10-31': 3})), 'units')).toMatchObject({
      value: 0,
      before: {value: 0},
    });
  });

  it('looks for that at the whole period before when it is longer', () => {
    const lastYear = alone(drinker({'2025-01-01': 1}), {since: '2024-01-01'});
    expect(rowOf(lastYear, 'freeDays', {kind: 'year'})?.state).toBe('figure');
    const before = alone(drinker({'2024-12-31': 1}), {since: '2024-01-01'});
    expect(rowOf(before, 'freeDays', {kind: 'year'})?.state).toBe(
      'nothingLogged',
    );
  });

  it('is nothing logged before the first day, without saying why', () => {
    const began = drinker({'2026-12-12': 3}, {from: '2026-12-12'});
    expect(states(began, {offset: -1})).toEqual(all('nothingLogged'));
    expect(states({shares: 'amounts', from: '2026-12-25'})).toEqual(
      all('nothingLogged'),
    );
  });

  it('is not loaded, and no claim, when days are missing', () => {
    const person = drinker({'2026-11-07': 1, '2026-12-05': 1});
    const short = alone(person, {since: '2026-11-01'});
    // November itself is here, and October, which it's compared with, isn't.
    expect(rowOf(short, 'freeDays', {offset: -1})).toEqual({
      state: 'notLoaded',
    });
    const whole = alone({...person, from: '2026-11-07'}, {since: '2026-11-01'});
    expect(rowOf(whole, 'freeDays', {offset: -1})?.state).toBe('figure');
  });
});

describe('somebody who began on the way', () => {
  const began = (from: string) =>
    alone(drinker({[from]: 2, '2026-12-20': 1}, {from}));

  it('counts from their first day with drinks on', () => {
    expect(rowOf(began('2026-12-12'), 'freeDays')).toEqual({
      state: 'figure',
      value: 11,
      outOf: 13,
      since: toDayNumber('2026-12-12'),
      before: undefined,
    });
    expect(rowOf(began('2026-12-12'), 'drinks')).toMatchObject({
      since: toDayNumber('2026-12-12'),
    });
  });

  it('has no since when that was the first day of the period', () => {
    expect(rowOf(began('2026-12-01'), 'units')).toMatchObject({
      since: undefined,
      before: undefined,
    });
  });

  it('is compared only with days they were all there for', () => {
    FIGURES.filter(figure => figure !== 'drinks').forEach(figure => {
      expect(rowOf(began('2026-11-02'), figure)).toMatchObject({
        since: undefined,
        before: undefined,
      });
      // On the first of them is from the first one on.
      expect(rowOf(began('2026-11-01'), figure)).toMatchObject({
        since: undefined,
        before: {value: expect.any(Number) as number},
      });
    });
    expect(rowOf(began('2026-11-01'), 'freeDays')).toMatchObject({
      before: {value: 23, outOf: 24},
    });
  });

  it('has no change to put in words either', () => {
    // 17 days of October and all of November: not "13 more than in October".
    const person = drinker(
      {'2026-10-15': 2, '2026-11-20': 1},
      {from: '2026-10-15'},
    );
    const card = cardOf(alone(person), 'freeDays', {offset: -1});
    expect(card.rows[0]).toMatchObject({
      value: 29,
      outOf: 30,
      before: undefined,
    });
    expect(card.change).toBeUndefined();
    expect(cardOf(alone(person), 'units', {offset: -1}).change).toBeUndefined();
  });

  it('leaves the period with nothing to compare it with, if nobody was', () => {
    const since = (from: string) => look(began(from)).context.reference;
    expect(since('2026-11-02')).toBeUndefined();
    expect(since('2026-11-01')).toBeDefined();
  });

  it('is asked on their own, whoever else was there', () => {
    const statistics = buildGroupStatistics({
      people: {
        [ME]: drinker({'2026-11-20': 1, '2026-12-01': 1}, {from: '2026-11-20'}),
        [KUBA]: drinker({'2026-11-02': 5, '2026-12-01': 5}),
      },
    });
    expect(rowOf(statistics, 'units')).toMatchObject({before: undefined});
    expect(rowOf(statistics, 'units', {}, KUBA)).toMatchObject({
      before: {value: 5},
    });
  });
});

describe('the scale of the bars', () => {
  const people = {
    [ME]: drinker({'2026-11-07': 14, '2026-12-05': 2}),
    [KUBA]: drinker({'2026-11-07': 3, '2026-12-05': 9}),
    [TERKA]: {shares: 'days', days: {'2026-12-05': true}},
  } satisfies Record<string, GroupStatisticsPerson>;
  const statistics = buildGroupStatistics({people});

  it('is the largest figure of either period', () => {
    expect(cardOf(statistics, 'units').scale).toBe(14);
    expect(cardOf(statistics, 'sessions').scale).toBe(1);
  });

  it('is the days of the period for alcohol-free ones, or of the longer one', () => {
    expect(cardOf(statistics, 'freeDays').scale).toBe(24);
    const dry = alone(drinker({'2026-02-28': 1, '2026-01-01': 1}), {
      since: '2025-12-01',
      until: '2026-03-31',
    });
    expect(cardOf(dry, 'freeDays').scale).toBe(31);
    // 28 days of February next to January, with 30 of 31 free ones.
    const february = cardOf(dry, 'freeDays', {offset: -1});
    expect(february.rows[0]).toMatchObject({
      value: 27,
      outOf: 28,
      before: {value: 30, outOf: 31},
    });
    expect(february.scale).toBe(31);
  });

  it('is nothing without a figure, and a bar then too', () => {
    expect(cardOf(statistics, 'drinks').scale).toBe(0);
    expect(cardOf(statistics, 'units', {offset: -12}).scale).toBe(0);
    expect(cardOf(statistics, 'units', {drinksToUnits: {}}).scale).toBe(0);
    expect(getBarPart(0, 0)).toBe(0);
    expect(getBarPart(7, 14)).toBe(0.5);
  });
});

describe('the change of the user', () => {
  const change = (before: number, now: number, figure: CardFigure = 'units') =>
    cardOf(alone(drinker({'2026-11-07': before, '2026-12-05': now})), figure)
      .change;

  it('is about the same under one unit, or under a tenth', () => {
    expect(change(5, 5.9)).toEqual({difference: 0.9, trend: 'same'});
    expect(change(5, 6)).toEqual({difference: 1, trend: 'more'});
    expect(change(6, 5)).toEqual({difference: -1, trend: 'fewer'});
    expect(change(50, 45.1)).toEqual({difference: -4.9, trend: 'same'});
    expect(change(50, 45)).toEqual({difference: -5, trend: 'fewer'});
    // 13.2 - 12 is a hair less than a tenth of 12.
    expect(change(12, 13.2)).toEqual({difference: 1.2, trend: 'more'});
  });

  it('is by the rule of Statistics', () => {
    const options = {
      limits: LIMITS,
      weekStart: 1,
      today: toDayNumber('2026-12-24'),
    } as const;
    for (let before = 0; before <= 30; before += 3) {
      for (let now = 0; now <= 36; now += 1.3) {
        const ledger = makeLedger(
          makeHistory({'2026-11-07': before, '2026-12-05': now}),
        );
        const {units} = compareWindows(
          summarizeWindow(
            ledger,
            windowOf('2026-12-01', '2026-12-24'),
            options,
          ),
          summarizeWindow(
            ledger,
            windowOf('2026-11-01', '2026-11-24'),
            options,
          ),
        );
        expect(change(before, now)?.trend).toBe(units.trend);
        expect(change(before, now)?.difference).toBeCloseTo(units.difference);
      }
    }
  });

  it('names one day and one session', () => {
    const days = {...everyDay('2026-11-01', '2026-11-20')};
    const more = {...everyDay('2026-12-01', '2026-12-19')};
    const statistics = alone(drinker({...days, ...more}));
    expect(cardOf(statistics, 'freeDays').change).toEqual({
      difference: 1,
      trend: 'more',
    });
    expect(cardOf(statistics, 'sessions').change).toEqual({
      difference: -1,
      trend: 'fewer',
    });
    expect(change(5, 9, 'sessions')).toEqual({difference: 0, trend: 'same'});
  });

  it('is nothing without both figures, and nobody else has one', () => {
    expect(
      cardOf(alone(drinker({'2026-12-12': 1}, {from: '2026-12-12'})), 'units')
        .change,
    ).toBeUndefined();
    expect(change(5, 9, 'drinks')).toBeUndefined();
    const others = buildGroupStatistics({
      people: {[KUBA]: drinker({'2026-11-07': 1, '2026-12-05': 9})},
    });
    expect(cardOf(others, 'units').change).toBeUndefined();
  });
});

describe('two people side by side', () => {
  const pairOf = (
    people: Record<string, GroupStatisticsPerson>,
    otherID = KUBA,
  ) => {
    const {people: compared, context} = look(buildGroupStatistics({people}));
    return getPairCards(compared, otherID, context);
  };
  const mine = drinker({'2026-11-07': 4, '2026-12-05': 2});
  const theirs = drinker({'2026-11-07': 6, '2026-12-05': 8});

  it('has a card for every figure, on a scale of the two', () => {
    const cards = pairOf({
      [TERKA]: drinker({'2026-12-05': 100}),
      [KUBA]: theirs,
      [ME]: mine,
    });
    expect(cards.map(({figure}) => figure)).toEqual([
      'freeDays',
      'units',
      'unitsPerDay',
      'sessions',
      'drinks',
    ]);
    cards.forEach(({rows}) => {
      expect(rows.map(({userID}) => userID)).toEqual([ME, KUBA]);
    });
    expect(cards[1]).toMatchObject({
      scale: 8,
      change: {difference: -2, trend: 'fewer'},
    });
  });

  it('has only alcohol-free days when either shows no more', () => {
    const onlyDays = {
      shares: 'days',
      days: {'2026-12-05': true},
    } satisfies GroupStatisticsPerson;
    [
      {[ME]: mine, [KUBA]: onlyDays},
      {[ME]: onlyDays, [KUBA]: onlyDays},
      {[ME]: mine, [KUBA]: {shares: 'month'} as const},
    ].forEach(people => {
      expect(pairOf(people).map(({figure}) => figure)).toEqual(['freeDays']);
    });
  });

  it('shows no units from before the user chose to share less', () => {
    const {people, context} = look(
      buildGroupStatistics({people: {[ME]: mine, [KUBA]: theirs}}),
      {group: buildGroup({shares_month: true, shares_statistics: 'days'})},
    );
    const cards = getPairCards(people, KUBA, context);
    expect(cards.map(({figure}) => figure)).toEqual(['freeDays']);
    expect(getCard('units', people, context).rows).toMatchObject([
      {userID: ME, state: 'daysOnly'},
      {userID: KUBA, state: 'daysOnly'},
    ]);
  });

  it('is empty once the other one is gone', () => {
    expect(pairOf({[ME]: mine, [KUBA]: theirs}, TERKA)).toEqual([]);
  });
});

it('knows every kind of drink there is', () => {
  Object.values(CONST.DRINKS.KEYS).forEach(key => {
    const row = rowOf(
      alone({
        shares: 'amounts',
        days: {'2026-12-01': {sessions: 1, drinks: {[key]: 1}}},
      }),
      'drinks',
    );
    const isOther = key === CONST.DRINKS.KEYS.OTHER;
    expect(JSON.stringify(row).includes('"other"')).toBe(isOther);
  });
});
