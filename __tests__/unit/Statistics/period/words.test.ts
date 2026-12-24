/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */

/**
 * Which sentence the Statistics screen picks and how it reads (docs/statistics.md
 * §2.2 and §3). Everything goes through a real ledger, so a wrong pick can't
 * hide behind made-up figures.
 */
import * as Localize from '@libs/Localize';
import {
  bucketWindow,
  buildLedger,
  compareWindows,
  getPeriod,
  getReference,
  hoursOfDay,
  summarizeWindow,
  toDayNumber,
} from '@libs/Statistics/ledger';
import type {
  Change,
  Ledger,
  PeriodKind,
  ReferenceKind,
} from '@libs/Statistics/ledger';
import createStatisticsWords from '@screens/Statistics/period/words';
import type {StatisticsWords} from '@screens/Statistics/period/words';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {DrinksToUnits} from '@src/types/onyx/Preferences';

const DRINKS_TO_UNITS: DrinksToUnits = {
  small_beer: 0.5,
  beer: 1,
  wine: 1,
  weak_shot: 0.5,
  strong_shot: 1,
  cocktail: 1.5,
  other: 1,
};
const LIMITS = {yellow: 5, orange: 10};
const MONDAY = 1;
/** A Wednesday. */
const TODAY = toDayNumber('2026-12-23');

type Locale = 'en' | 'cs_cz';

function getWords(locale: Locale = CONST.LOCALES.EN): StatisticsWords {
  return createStatisticsWords({
    translate: (key, ...params) => Localize.translate(locale, key, ...params),
    preferredLocale: locale,
    today: TODAY,
  });
}

/** One session a day, with so many beers, at 20:00 UTC. */
function getLedger(beersByDay: Record<string, number>): Ledger {
  const sessions: Record<string, DrinkingSession> = {};
  Object.entries(beersByDay).forEach(([day, beers]) => {
    const start = Date.parse(`${day}T20:00:00Z`);
    sessions[day] = {
      type: CONST.SESSION.TYPES.LIVE,
      start_time: start,
      end_time: start + 1,
      ongoing: false,
      timezone: 'UTC' as DrinkingSession['timezone'],
      blackout: false,
      note: '',
      drinks: beers > 0 ? {[start]: {beer: beers}} : {},
    };
  });
  return buildLedger(sessions, {
    personId: 'me',
    drinksToUnits: DRINKS_TO_UNITS,
    timezone: 'UTC',
  });
}

/** The sentences of a period, the way the cards ask for them. */
function read(
  ledger: Ledger,
  {
    kind = 'month',
    offset = 0,
    reference: referenceKind = 'previous',
    locale,
  }: {
    kind?: PeriodKind;
    offset?: number;
    reference?: ReferenceKind;
    locale?: Locale;
  } = {},
) {
  const words = getWords(locale);
  const periodOptions = {
    today: TODAY,
    weekStart: MONDAY,
    firstDay: ledger.firstDay,
  } as const;
  const options = {limits: LIMITS, weekStart: MONDAY, today: TODAY} as const;
  const period = getPeriod(kind, offset, periodOptions);
  const reference = getReference(period, referenceKind, periodOptions);
  const summary = summarizeWindow(ledger, period.window, options);
  if (!reference) {
    return {units: words.unitsSentence(summary), driver: undefined};
  }
  const before = summarizeWindow(ledger, reference.comparable, options);
  const comparison = compareWindows(summary, before);
  const when = words.whenReference(kind, reference);
  return {
    units: words.unitsSentence(summary, {
      before,
      units: comparison.units,
      when,
    }),
    driver: words.driverSentence(
      comparison,
      when,
      summary.units > 0 && before.units > 0,
    ),
    coveredFrom: reference.coveredFrom,
  };
}

/** Far enough back for every comparison in here to be covered. */
const OLD_DAY = {'2024-01-05': 1};

describe('the sentence under the total', () => {
  it('compares the days so far with the same days, by date', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-11-07': 10,
      '2026-11-28': 40,
      '2026-12-05': 4,
    });
    expect(read(ledger).units).toBe(
      '6 fewer than at this point in November (10)',
    );
  });

  it('names the whole month once the period is over', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-10-10': 3,
      '2026-11-07': 10,
    });
    expect(read(ledger, {offset: -1}).units).toBe('7 more than in October (3)');
  });

  it('says about the same under one unit or a tenth', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-11-07': 40,
      '2026-12-05': 42,
    });
    expect(read(ledger).units).toBe(
      'About the same as at this point in November (40)',
    );
  });

  it('gives the year when it is another one', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2025-12-07': 10,
      '2026-12-05': 4,
    });
    expect(read(ledger, {reference: 'yearBefore'}).units).toBe(
      '6 fewer than at this point in December 2025 (10)',
    );
  });

  it('uses the shown figures, so the reader can check the sum', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-11-07': 200,
      '2026-12-05': 128,
    });
    expect(read(ledger).units).toBe(
      '72 fewer than at this point in November (200)',
    );
  });

  it('counts sessions when there is nothing to compare with', () => {
    const ledger = getLedger({'2026-12-05': 4, '2026-12-12': 2});
    expect(read(ledger).units).toBe('2 sessions on 2 days');
    expect(read(getLedger({'2026-12-05': 4})).units).toBe('1 session on 1 day');
  });

  it('says since when there is anything, if that is part of the earlier period', () => {
    const ledger = getLedger({
      '2026-11-08': 4,
      '2026-12-05': 4,
    });
    const {coveredFrom} = read(ledger);
    expect(coveredFrom).toBe(toDayNumber('2026-11-08'));
    expect(getWords().startedLogging(toDayNumber('2026-11-08'))).toBe(
      'You started logging on 8 November 2026.',
    );
  });

  it.each([
    ['week', 0, 'previous', 'at this point the week before'],
    ['week', 0, 'yearBefore', 'at this point a year earlier'],
    ['week', -1, 'previous', 'the week before'],
    ['week', -1, 'yearBefore', 'in the same week a year earlier'],
    ['month', 0, 'previous', 'at this point in November'],
    ['month', 0, 'yearBefore', 'at this point in December 2025'],
    ['month', -1, 'previous', 'in October'],
    ['halfYear', 0, 'previous', 'at this point in the 6 months before'],
    ['halfYear', 0, 'yearBefore', 'at this point a year earlier'],
    ['halfYear', -1, 'previous', 'in the 6 months before'],
    ['year', 0, 'previous', 'at this point in 2025'],
    ['year', -1, 'previous', 'in 2024'],
  ] as const)(
    'words a %s at %d against %s',
    (kind, offset, reference, when) => {
      const periodOptions = {
        today: TODAY,
        weekStart: MONDAY,
        firstDay: toDayNumber('2020-01-01'),
      } as const;
      const found = getReference(
        getPeriod(kind, offset, periodOptions),
        reference,
        periodOptions,
      );
      expect(found && getWords().whenReference(kind, found)).toBe(when);
    },
  );
});

describe('what drove the change', () => {
  it('names the days', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-11-03': 5,
      '2026-11-10': 5,
      '2026-11-17': 5,
      '2026-12-05': 5,
    });
    expect(read(ledger).driver).toBe(
      'Fewer units than at this point in November, mostly because you drank on fewer days.',
    );
  });

  it('names the amount', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-11-03': 2,
      '2026-12-05': 9,
    });
    expect(read(ledger).driver).toBe(
      'More units than at this point in November, mostly because you drank more each time.',
    );
  });

  it('names both', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-11-03': 2,
      '2026-12-05': 4,
      '2026-12-06': 4,
    });
    expect(read(ledger).driver).toBe(
      'More units than at this point in November: you drank on more days, and more each time.',
    );
  });

  it('says both when they pull in opposite directions', () => {
    const more = getLedger({
      ...OLD_DAY,
      '2026-11-03': 12,
      '2026-12-05': 3,
      '2026-12-06': 3,
    });
    expect(read(more).driver).toBe(
      'You drank on more days, but less each time.',
    );
    const fewer = getLedger({
      ...OLD_DAY,
      '2026-11-03': 3,
      '2026-11-04': 3,
      '2026-12-05': 12,
    });
    expect(read(fewer).driver).toBe(
      'You drank on fewer days, but more each time.',
    );
  });

  it('has nothing to explain against an empty month', () => {
    const ledger = getLedger({...OLD_DAY, '2026-12-05': 3});
    expect(read(ledger).driver).toBeUndefined();
    expect(read(ledger).units).toBe(
      '3 more than at this point in November (0)',
    );
  });
});

describe('numbers', () => {
  it('shows one decimal whenever there is one', () => {
    const words = getWords();
    expect(words.figure(4.66)).toBe('4.7');
    expect(words.figure(5)).toBe('5');
    expect(words.figure(99.96)).toBe('100');
    expect(words.figure(128.4)).toBe('128.4');
    expect(words.figure(1020.5)).toBe('1,020.5');
    expect(words.figure(1021)).toBe('1,021');
    expect(words.figure(9999.94)).toBe('9,999.9');
    expect(words.figure(12345.6)).toBe('12,346');
    expect(words.units(1)).toBe('1 unit');
    expect(words.units(0.5)).toBe('0.5 units');
  });

  it('takes the right form in Czech', () => {
    const words = getWords(CONST.LOCALES.CS_CZ);
    expect([1, 2, 5, 0].map(words.days)).toEqual([
      '1 den',
      '2 dny',
      '5 dní',
      '0 dní',
    ]);
    expect([1, 1.5, 3, 12].map(words.units)).toEqual([
      '1 jednotka',
      '1,5 jednotky',
      '3 jednotky',
      '12 jednotek',
    ]);
    // A rounded total is counted as it's shown: 5.04 reads as 5.
    expect(words.units(5.04)).toBe('5 jednotek');
    expect([1, 2, 5].map(words.sessions)).toEqual([
      '1 relace',
      '2 relace',
      '5 relací',
    ]);
    expect(words.stepName(1, LIMITS)).toBe('Do 5 jednotek');
    expect(words.stepName(1, {yellow: 2.5, orange: 4})).toBe('Do 2,5 jednotky');
    expect(words.stepName(3, {yellow: 2, orange: 4})).toBe('Nad 4 jednotky');
  });
});

describe('the period with nothing in it', () => {
  const nameEmpty = (
    offset: number,
    locale?: Locale,
    kind: PeriodKind = 'halfYear',
  ) => {
    const {whenPeriod} = getWords(locale);
    const period = getPeriod(kind, offset, {
      today: TODAY,
      weekStart: MONDAY,
      firstDay: toDayNumber('2020-01-01'),
    });
    return Localize.translate(
      locale ?? CONST.LOCALES.EN,
      'periodStatistics.nothingLogged',
      {when: whenPeriod(period)},
    );
  };

  it('is the one on screen, not the current one', () => {
    expect(nameEmpty(0)).toBe('Nothing logged in these 6 months.');
    expect(nameEmpty(-6)).toBe('Nothing logged from July to December 2023.');
    expect(nameEmpty(-6, CONST.LOCALES.CS_CZ)).toBe(
      'Od července do prosince 2023 nemáte nic zaznamenáno.',
    );
  });

  it('tells a week that is over from this one', () => {
    const czech = CONST.LOCALES.CS_CZ;
    expect(nameEmpty(0, undefined, 'week')).toBe('Nothing logged this week.');
    expect(nameEmpty(-1, undefined, 'week')).toBe('Nothing logged that week.');
    expect(nameEmpty(0, czech, 'week')).toBe(
      'Tento týden nemáte nic zaznamenáno.',
    );
    expect(nameEmpty(-1, czech, 'week')).toBe(
      'V tom týdnu nemáte nic zaznamenáno.',
    );
  });

  it('names the whole history from its first month on, not by that month', () => {
    expect(nameEmpty(0, undefined, 'all')).toBe(
      'Nothing logged since January 2020.',
    );
    expect(nameEmpty(0, CONST.LOCALES.CS_CZ, 'all')).toBe(
      'Od ledna 2020 nemáte nic zaznamenáno.',
    );
  });
});

describe('the alcohol-free days', () => {
  it.each([
    [0, 1, '0 of 1 day was alcohol-free', '0 z 1 dne bez alkoholu'],
    [1, 1, '1 of 1 day was alcohol-free', '1 z 1 dne bez alkoholu'],
    [0, 2, '0 of 2 days were alcohol-free', '0 z 2 dní bez alkoholu'],
    [1, 2, '1 of 2 days was alcohol-free', '1 z 2 dní bez alkoholu'],
    [17, 23, '17 of 23 days were alcohol-free', '17 z 23 dní bez alkoholu'],
  ])('reads right for %d of %d', (count, total, inEnglish, inCzech) => {
    const params = {
      count,
      text: String(count),
      total,
      totalText: String(total),
    };
    const key = 'periodStatistics.daysCard.alcoholFree';
    expect(Localize.translate(CONST.LOCALES.EN, key, params)).toBe(inEnglish);
    expect(Localize.translate(CONST.LOCALES.CS_CZ, key, params)).toBe(inCzech);
  });
});

describe('the change under a half of the sum', () => {
  it.each([
    [CONST.LOCALES.EN, ['2 more', '2 fewer', 'about the same', 'the same']],
    [CONST.LOCALES.CS_CZ, ['o 2 více', 'o 2 méně', 'zhruba stejně', 'stejně']],
  ])('starts in lower case in %s', (locale, texts) => {
    const {changeText} = getWords(locale);
    const change = (trend: Change['trend']): Change => ({difference: 0, trend});
    expect([
      changeText(12, 10, change('more')),
      changeText(10, 12, change('fewer')),
      changeText(100, 99, change('same')),
      changeText(10, 10, change('same')),
    ]).toEqual(texts);
  });
});

describe('Czech sentences', () => {
  it('declines the month', () => {
    const ledger = getLedger({
      ...OLD_DAY,
      '2026-10-10': 3,
      '2026-11-07': 10,
      '2026-12-05': 4,
    });
    const locale = CONST.LOCALES.CS_CZ;
    expect(read(ledger, {locale}).units).toBe(
      'O 6 méně než touto dobou v listopadu (10)',
    );
    expect(read(ledger, {locale, offset: -1}).units).toBe(
      'O 7 více než v říjnu (3)',
    );
  });

  it.each([
    ['week', 'previous', 'touto dobou o týden dříve'],
    ['week', 'yearBefore', 'touto dobou o rok dříve'],
    ['month', 'previous', 'touto dobou v listopadu'],
    ['month', 'yearBefore', 'touto dobou v prosinci 2025'],
    ['halfYear', 'previous', 'touto dobou v předchozích 6 měsících'],
    ['halfYear', 'yearBefore', 'touto dobou o rok dříve'],
    ['year', 'previous', 'touto dobou v roce 2025'],
  ] as const)('words a running %s against %s', (kind, reference, when) => {
    const periodOptions = {
      today: TODAY,
      weekStart: MONDAY,
      firstDay: toDayNumber('2020-01-01'),
    } as const;
    const found = getReference(
      getPeriod(kind, 0, periodOptions),
      reference,
      periodOptions,
    );
    expect(
      found && getWords(CONST.LOCALES.CS_CZ).whenReference(kind, found),
    ).toBe(when);
  });

  it('declines the weekdays', () => {
    const ledger = getLedger({'2026-12-04': 3, '2026-12-05': 3});
    const {unitsByWeekday} = summarizeWindow(
      ledger,
      {start: toDayNumber('2026-12-01'), end: TODAY},
      {limits: LIMITS, weekStart: MONDAY, today: TODAY},
    );
    expect(
      getWords(CONST.LOCALES.CS_CZ)
        .weekdaySentence(unitsByWeekday)
        .replace(/\u00a0/g, ' '),
    ).toBe('Na pátek a sobotu připadá 100 % vašich jednotek.');
  });
});

describe('names', () => {
  const windowOf = (start: string, end: string) => ({
    start: toDayNumber(start),
    end: toDayNumber(end),
  });

  it('writes a week in one month, across two, and in another year', () => {
    const words = getWords();
    expect(words.dayRange(windowOf('2026-12-14', '2026-12-20'))).toBe(
      '14 to 20 Dec',
    );
    expect(words.dayRange(windowOf('2026-11-30', '2026-12-06'))).toBe(
      '30 Nov to 6 Dec',
    );
    expect(words.dayRange(windowOf('2025-12-15', '2025-12-21'))).toBe(
      '15 to 21 Dec 2025',
    );
    const czech = getWords(CONST.LOCALES.CS_CZ);
    expect(czech.dayRange(windowOf('2026-12-14', '2026-12-20'))).toBe(
      '14. až 20. prosince',
    );
    expect(czech.dayRange(windowOf('2026-11-30', '2026-12-06'))).toBe(
      '30. 11. až 6. 12.',
    );
  });

  it.each([
    ['2022-11-15', 'Since November 2022', 'Od listopadu 2022'],
    ['2015-11-15', 'Since November 2015', 'Od listopadu 2015'],
    ['2026-10-14', 'Since October 2026', 'Od října 2026'],
  ])('names the whole history by its first day, %s', (day, name, inCzech) => {
    const period = getPeriod('all', 0, {
      today: TODAY,
      weekStart: MONDAY,
      firstDay: toDayNumber(day),
    });
    expect(getWords().periodName(period)).toBe(name);
    expect(getWords(CONST.LOCALES.CS_CZ).periodName(period)).toBe(inCzech);
  });

  it('names six months so that each month is in one name, up to seven in it', () => {
    const words = getWords();
    const toMonth = (text: string, year: string) =>
      Number(year) * 12 +
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul']
        .concat(['Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
        .indexOf(text);
    const problems: string[] = [];
    const firstDay = toDayNumber('2026-01-01');
    for (let day = firstDay; day < firstDay + 365; day += 1) {
      ([0, 1] as const).forEach(weekStart => {
        let next: {name: string; from: number} | undefined;
        for (let offset = 0; offset >= -13; offset -= 1) {
          const name = words.periodName(
            getPeriod('halfYear', offset, {
              today: day,
              weekStart,
              firstDay: undefined,
            }),
          );
          const [, from, fromYear, to, year] =
            /^(\w+)(?: (\d+))? to (\w+) (\d+)$/.exec(name) ?? [];
          const first = toMonth(from, fromYear ?? year);
          const last = toMonth(to, year);
          if (last - first + 1 > 7 || (next && last !== next.from - 1)) {
            problems.push(`${name}, then ${next?.name}`);
          }
          next = {name, from: first};
        }
      });
    }
    expect(problems).toEqual([]);
  });

  it('names six months by the months that hold their ends', () => {
    const period = getPeriod('halfYear', 0, {
      today: TODAY,
      weekStart: MONDAY,
      firstDay: undefined,
    });
    expect(getWords().periodName(period)).toBe('Jul to Dec 2026');
    expect(getWords(CONST.LOCALES.CS_CZ).periodName(period)).toBe(
      'Červenec až prosinec 2026',
    );
  });
});

describe('the name of a bar', () => {
  const nameMonths = (locale?: Locale) => {
    const ledger = getLedger({'2026-10-14': 2, '2026-12-01': 1});
    return bucketWindow(
      ledger,
      {start: toDayNumber('2026-10-01'), end: toDayNumber('2026-12-31')},
      'month',
      {limits: LIMITS, weekStart: MONDAY, today: TODAY},
    ).map(bucket => getWords(locale).barName(bucket, 'month', ledger.firstDay));
  };

  it('is the days that count where a month is not whole', () => {
    expect(nameMonths()).toEqual(['14 to 31 Oct', 'November', '1 to 23 Dec']);
  });

  it('works in Czech', () => {
    expect(nameMonths(CONST.LOCALES.CS_CZ)).toEqual([
      '14. až 31. října',
      'Listopad',
      '1. až 23. prosince',
    ]);
  });
});

describe('patterns', () => {
  const summarize = (ledger: Ledger) =>
    summarizeWindow(
      ledger,
      {start: toDayNumber('2026-11-01'), end: TODAY},
      {limits: LIMITS, weekStart: MONDAY, today: TODAY},
    );

  it('names one weekday, two of them in the order of the week, or none', () => {
    const words = getWords();
    const one = summarize(getLedger({'2026-11-06': 6, '2026-11-10': 2}));
    expect(words.weekdaySentence(one.unitsByWeekday)).toBe(
      'Friday makes up 75% of your units.',
    );
    const two = summarize(
      getLedger({
        '2026-11-07': 3.5 * 2,
        '2026-11-06': 6,
        '2026-11-09': 3,
        '2026-11-10': 3,
      }),
    );
    expect(words.weekdaySentence(two.unitsByWeekday)).toBe(
      'Friday and Saturday make up 68% of your units.',
    );
    const even = summarize(
      getLedger(
        Object.fromEntries(
          [9, 10, 11, 12, 13, 14, 15].map(day => [
            `2026-11-${String(day).padStart(2, '0')}`,
            2,
          ]),
        ),
      ),
    );
    expect(words.weekdaySentence(even.unitsByWeekday)).toBe(
      'No day of the week stands out.',
    );
  });

  it('goes by the averages the bars show, however often a weekday came', () => {
    const words = getWords();
    // 1 to 23 December has four Tuesdays and Wednesdays, and three Saturdays.
    const summarizeDecember = (beersByWeekday: Record<number, number[]>) =>
      summarizeWindow(
        getLedger(
          Object.fromEntries(
            Object.entries(beersByWeekday).flatMap(([beers, days]) =>
              days.map(day => [
                `2026-12-${String(day).padStart(2, '0')}`,
                Number(beers),
              ]),
            ),
          ),
        ),
        {start: toDayNumber('2026-12-01'), end: TODAY},
        {limits: LIMITS, weekStart: MONDAY, today: TODAY},
      ).unitsByWeekday;

    // Saturday has the tallest bar (5) and the fewest units (15 of 47).
    const two = summarizeDecember({
      4: [1, 8, 15, 22, 2, 9, 16, 23],
      5: [5, 12, 19],
    });
    expect(words.weekdaySentence(two)).toBe(
      'Tuesday and Saturday make up 66% of your units.',
    );
    // By units, Tuesday (15) comes too close to Saturday (18) to leave it out.
    const one = summarizeDecember({3: [1, 8, 15], 6: [5, 12, 19, 22]});
    expect(words.weekdaySentence(one)).toBe(
      'Saturday makes up 55% of your units.',
    );
  });

  it('names the three hours that hold the most, of what was logged live', () => {
    const hours = hoursOfDay(getLedger({'2026-11-06': 6, '2026-11-10': 2}), {
      start: toDayNumber('2026-11-01'),
      end: TODAY,
    });
    expect(getWords().hourSentence(hours)).toMatch(
      /^100% of the units you logged live fall between \d+:00 and \d+:00\.$/,
    );
    expect(getWords(CONST.LOCALES.CS_CZ).hourSentence(hours)).toMatch(
      /^Na dobu od \d+:00 do \d+:00 připadá 100\s% jednotek z vašich živých relací\.$/,
    );
  });
});
