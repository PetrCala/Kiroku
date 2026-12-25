/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */

/**
 * What the rows of a group's statistics say and what's read out
 * (docs/group-statistics.md, 4.5 and 4.7), in both languages.
 */
import createGroupStatisticsWords from '@components/Groups/statistics/words';
import type {CardText, RowText} from '@components/Groups/statistics/words';
import {getCard} from '@libs/GroupStatistics';
import type {CardFigure} from '@libs/GroupStatistics';
import * as Localize from '@libs/Localize';
import {toDayNumber} from '@libs/Statistics/ledger';
import createStatisticsWords from '@screens/Statistics/period/words';
import type {GroupStatistics} from '@src/types/onyx';
import {buildGroup, KUBA, ME, TERKA} from '../utils/groupFixtures';
import {
  buildGroupStatistics,
  drinker,
  everyDay,
  look,
} from '../utils/groupStatisticsFixtures';
import type {LookOptions} from '../utils/groupStatisticsFixtures';

type Locale = 'en' | 'cs_cz';

function describeCard(
  statistics: GroupStatistics,
  figure: CardFigure,
  locale: Locale = 'en',
  options?: LookOptions,
): CardText {
  const {people, context} = look(statistics, options);
  const today = toDayNumber(statistics.until);
  const translate: Parameters<typeof createStatisticsWords>[0]['translate'] = (
    path,
    ...params
  ) => Localize.translate(locale, path, ...params);
  const words = createStatisticsWords({
    translate,
    preferredLocale: locale,
    today,
  });
  return createGroupStatisticsWords({
    translate,
    preferredLocale: locale,
    words,
    today,
    period: context.period,
    reference: context.reference,
  }).describeCard(getCard(figure, people, context));
}

/** Kuba's row, next to a user who has a beer every other day. */
function kuba(
  person: GroupStatistics['people'][string],
  figure: CardFigure,
  locale: Locale = 'en',
  options?: LookOptions,
): RowText {
  const card = describeCard(
    buildGroupStatistics({
      since: '2025-01-01',
      people: {
        [ME]: drinker(everyDay('2025-01-01', '2026-12-24', 2)),
        [KUBA]: person,
      },
    }),
    figure,
    locale,
    options,
  );
  const row = card.rows.find(({userID}) => userID === KUBA);
  if (!row) {
    throw new Error('Kuba has no row');
  }
  return row;
}

const REGULAR = drinker({
  '2026-10-03': 1,
  '2026-11-20': 4,
  '2026-12-01': 5,
  '2026-12-02': 3,
});

describe('a row with a figure', () => {
  it('says it with its noun, and the one before without', () => {
    expect(kuba(REGULAR, 'units')).toMatchObject({
      name: 'Kuba',
      figure: {now: '8', before: 'was 4'},
      text: undefined,
      since: undefined,
      opens: 'pair',
      spoken: 'Kuba: 8 units by 24 December. By 24 November it was 4.',
    });
    expect(kuba(REGULAR, 'units', 'cs_cz')).toMatchObject({
      figure: {now: '8', before: 'dříve 4'},
      spoken: 'Kuba: 8 jednotek do 24. prosince. Do 24. listopadu to bylo 4.',
    });
  });

  it('counts alcohol-free days out of the days there were', () => {
    expect(kuba(REGULAR, 'freeDays')).toMatchObject({
      figure: {now: '22 of 24', before: 'was 23'},
      spoken:
        'Kuba: 22 of 24 alcohol-free days by 24 December. By 24 November it was 23.',
    });
    expect(kuba(REGULAR, 'freeDays', 'cs_cz')).toMatchObject({
      figure: {now: '22 z 24', before: 'dříve 23'},
      spoken:
        'Kuba: 22 z 24 dnů bez alkoholu do 24. prosince. Do 24. listopadu to bylo 23.',
    });
  });

  it('goes by the name of a period that is over', () => {
    expect(kuba(REGULAR, 'sessions', 'en', {offset: -1}).spoken).toBe(
      'Kuba: 1 session in November. In October it was 1.',
    );
    expect(kuba(REGULAR, 'sessions', 'cs_cz', {offset: -1}).spoken).toBe(
      'Kuba: 1 relace v listopadu. V říjnu to bylo 1.',
    );
  });

  it('says since when somebody has been there who began in the period', () => {
    const person = drinker({'2026-12-12': 3}, {from: '2026-12-12'});
    expect(kuba(person, 'freeDays')).toMatchObject({
      since: 'since 12 Dec',
      figure: {now: '12 of 13', before: undefined, beforePart: undefined},
      spoken:
        'Kuba, since 12 December: 12 of 13 alcohol-free days by 24 December.',
    });
    expect(kuba(person, 'freeDays', 'cs_cz')).toMatchObject({
      figure: {now: '12 ze 13'},
      spoken:
        'Kuba, od 12. prosince: 12 ze 13 dnů bez alkoholu do 24. prosince.',
    });
  });
});

describe('a row without a figure says why, and never a 0', () => {
  it.each([
    [
      'monthOnly',
      {shares: 'month'},
      'units',
      'Compares only this month and last',
      'Srovnává jen tento a minulý měsíc',
    ],
    [
      'daysOnly',
      {shares: 'days', days: {'2026-12-01': true}},
      'units',
      'Compares days only',
      'Srovnává jen dny',
    ],
    ['nothingLogged', drinker({}), 'units', 'Nothing logged', 'Bez záznamů'],
    [
      'noDrinks',
      drinker({'2026-11-20': 2}),
      'drinks',
      'No drinks',
      'Žádné drinky',
    ],
  ] as const)('for %s', (_state, person, figure, english, czech) => {
    expect(kuba(person, figure)).toMatchObject({
      figure: undefined,
      text: english,
      spoken: expect.stringMatching(`^Kuba: ${english}`) as string,
    });
    expect(kuba(person, figure, 'cs_cz').text).toBe(czech);
  });

  it('says 0 for somebody who had none and had some before', () => {
    const row = kuba(drinker({'2026-11-20': 2}), 'units');
    expect(row.figure).toMatchObject({
      now: '0',
      before: 'was 2',
      nowPart: 0,
    });
  });

  it('opens the month for whoever is only there', () => {
    expect(kuba({shares: 'month'}, 'freeDays').opens).toBe('month');
  });
});

describe('what somebody drinks', () => {
  const mixed = (drinks: Record<string, number>) => ({
    shares: 'amounts' as const,
    days: {'2026-12-01': {sessions: 1, drinks}},
  });

  it('is the two they had most, large and small together', () => {
    const person = mixed({small_beer: 3, beer: 4, wine: 2, cocktail: 1});
    expect(kuba(person, 'drinks')).toMatchObject({
      // It can break between the two, and nowhere else.
      text: '70%\u00a0beer · 20%\u00a0wine',
      spoken: 'Kuba: 70% beer, 20% wine by 24 December.',
    });
    // A space that doesn't break, as Czech has before the sign.
    expect(kuba(person, 'drinks', 'cs_cz').text).toMatch(
      /^70\s%\spivo · 20\s%\svíno$/,
    );
  });

  it('is read out with the period, as every figure is', () => {
    const person = drinker({'2026-11-20': 2});
    const spoken = (locale: Locale, offset = 0) =>
      kuba(person, 'drinks', locale, {offset}).spoken.replace(/\u00a0/g, ' ');
    expect(spoken('en', -1)).toBe('Kuba: 100% beer in November.');
    expect(spoken('cs_cz', -1)).toBe('Kuba: 100 % pivo v listopadu.');
    expect(spoken('en')).toBe('Kuba: No drinks by 24 December.');
    expect(spoken('cs_cz')).toBe('Kuba: Žádné drinky do 24. prosince.');
  });

  it('leaves out one that would be 0%', () => {
    expect(kuba(mixed({beer: 999, wine: 1}), 'drinks').text).toBe(
      '100%\u00a0beer',
    );
  });
});

describe('the card', () => {
  const PEOPLE = {
    [ME]: drinker({'2026-10-05': 1, '2026-11-07': 6, '2026-12-05': 2}),
    [KUBA]: REGULAR,
  };
  const statistics = buildGroupStatistics({
    since: '2025-01-01',
    people: PEOPLE,
  });

  it("puts the user's own change in words, and what the bars stand for", () => {
    expect(describeCard(statistics, 'units')).toMatchObject({
      change: '4 fewer than at this point in November.',
      legend: {now: 'by 24 December', before: 'by 24 November'},
    });
    expect(describeCard(statistics, 'units', 'cs_cz')).toMatchObject({
      legend: {now: 'do 24. prosince', before: 'do 24. listopadu'},
    });
  });

  it('says as many when nothing changed', () => {
    expect(describeCard(statistics, 'sessions').change).toBe(
      'As many as at this point in November.',
    );
  });

  it('has no legend and no change for what everyone drinks', () => {
    expect(describeCard(statistics, 'drinks')).toMatchObject({
      change: undefined,
      legend: undefined,
    });
  });

  it.each(['en', 'cs_cz'] as const)(
    'names the user and nobody else in it, in %s',
    locale => {
      (['freeDays', 'units', 'sessions'] as const).forEach(figure =>
        expect(describeCard(statistics, figure, locale).change).not.toMatch(
          /Kuba/,
        ),
      );
    },
  );
});

/** This period and the one before, of every kind, next to each comparison. */
function everyPeriod(): Array<
  [
    NonNullable<LookOptions['kind']>,
    number,
    NonNullable<LookOptions['comparison']>,
  ]
> {
  const kinds = ['week', 'month', 'halfYear', 'year'] as const;
  return kinds.flatMap(kind =>
    [0, -1].flatMap(offset =>
      (kind === 'year'
        ? (['previous'] as const)
        : (['previous', 'yearBefore'] as const)
      ).map(
        comparison =>
          [kind, offset, comparison] as [
            typeof kind,
            number,
            typeof comparison,
          ],
      ),
    ),
  );
}

/** Whatever comes out, nothing is missing in it. */
describe.each(['en', 'cs_cz'] as const)('all of it in %s', locale => {
  const people: GroupStatistics['people'] = {
    [ME]: drinker(everyDay('2025-01-01', '2026-12-24', 3)),
    [KUBA]: drinker(everyDay('2026-08-20', '2026-12-24', 5), {
      from: '2026-08-20',
    }),
    [TERKA]: {shares: 'days', days: {'2026-12-20': true}},
  };
  const statistics = buildGroupStatistics({since: '2023-01-01', people});
  const FIGURES: CardFigure[] = [
    'freeDays',
    'units',
    'unitsPerDay',
    'sessions',
    'drinks',
  ];

  it.each(everyPeriod())('for %s, %i periods back, next to %s', (...args) => {
    const [kind, offset, comparison] = args;
    FIGURES.forEach(figure => {
      const card = describeCard(statistics, figure, locale, {
        kind,
        offset,
        comparison,
        group: buildGroup({shares_month: true, shares_statistics: 'amounts'}),
      });
      const texts = [
        card.change,
        card.legend?.now,
        card.legend?.before,
        ...card.rows.flatMap(row => [
          row.spoken,
          row.text,
          row.since,
          row.figure?.now,
          row.figure?.before,
        ]),
      ].filter(text => text !== undefined);
      expect(texts.length).toBeGreaterThan(3);
      texts.forEach(text => {
        expect(text).not.toMatch(
          /undefined|null|NaN|\[object|\s{2}|[\u2013\u2014]/,
        );
        expect(text.trim()).toBe(text);
      });
      card.rows.forEach(({spoken}) => expect(spoken).toMatch(/\.$/));
    });
  });
});
