/** What the cards are made from: bars, comparisons, and what stands behind a bar. */
import {DAY_TONE} from '@components/Statistics/period/chart/tones';
import {
  bucketWindow,
  buildLedger,
  getPeriod,
  hoursOfDay,
  summarizeWindow,
  toDayNumber,
} from '@libs/Statistics/ledger';
import type {Ledger, PeriodKind, Reference} from '@libs/Statistics/ledger';
import {
  getAxis,
  getBusiestHours,
  getChartKey,
  getReferences,
  getSessions,
  getUnitsBars,
  hasHourPattern,
  hasWeekdayPattern,
  pickReference,
} from '@screens/Statistics/period/figures';
import type {AxisText} from '@screens/Statistics/period/figures';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type Drinks from '@src/types/onyx/Drinks';

const TODAY = toDayNumber('2026-12-23');
const OPTIONS = {
  limits: {yellow: 5, orange: 10},
  weekStart: 1,
  today: TODAY,
} as const;

type MadeUp = {
  at: string;
  drinks: Drinks;
  isBlackout?: boolean;
  isLive?: boolean;
};

function getLedger(list: MadeUp[]): Ledger {
  const sessions = list.map(({at, drinks, isBlackout, isLive}, index) => {
    const start = Date.parse(`${at}:00Z`);
    const session: DrinkingSession = {
      type: isLive ? CONST.SESSION.TYPES.LIVE : CONST.SESSION.TYPES.EDIT,
      start_time: start,
      end_time: start,
      ongoing: false,
      timezone: 'UTC' as DrinkingSession['timezone'],
      blackout: !!isBlackout,
      note: '',
      drinks: {[start]: drinks},
    };
    return [`session-${index}`, session] as const;
  });
  return buildLedger(Object.fromEntries(sessions), {
    personId: 'me',
    drinksToUnits: {
      small_beer: 0.5,
      beer: 1,
      wine: 1,
      weak_shot: 0.5,
      strong_shot: 1,
      cocktail: 1.5,
      other: 1,
    },
    timezone: 'UTC',
  });
}

const LEDGER = getLedger([
  {at: '2026-12-02T20:00', drinks: {beer: 3}, isLive: true},
  {at: '2026-12-02T22:00', drinks: {wine: 4}},
  {at: '2026-12-04T21:00', drinks: {beer: 12}, isLive: true},
  {at: '2026-12-05T21:00', drinks: {}, isBlackout: true},
  {at: '2026-12-09T20:00', drinks: {wine: 1}, isLive: true},
]);

const DECEMBER = getPeriod('month', 0, {
  ...OPTIONS,
  firstDay: LEDGER.firstDay,
});

describe('getUnitsBars', () => {
  it('gives a day its calendar colour, dry, blacked out and to come', () => {
    const bars = getUnitsBars(
      bucketWindow(LEDGER, DECEMBER.window, 'day', OPTIONS),
    );
    expect(bars).toHaveLength(31);
    expect(bars[0].state).toBe('untracked');
    expect(bars[1].parts).toEqual([{tone: DAY_TONE.MEDIUM, value: 7}]);
    expect(bars[2]).toEqual(
      expect.objectContaining({parts: [], state: 'counted'}),
    );
    expect(bars[3].parts).toEqual([{tone: DAY_TONE.HEAVY, value: 12}]);
    expect(bars[4].parts).toEqual([{tone: DAY_TONE.BLACKOUT, value: 0}]);
    expect(bars[23].state).toBe('upcoming');
  });

  it('says which bars are not whole, and never a day', () => {
    const {window} = getPeriod('year', 0, {
      ...OPTIONS,
      firstDay: LEDGER.firstDay,
    });
    const months = getUnitsBars(bucketWindow(LEDGER, window, 'month', OPTIONS));
    expect(months.at(-1)?.isPartial).toBe(true);
    expect(months.at(0)?.isPartial).toBe(false);
    const days = getUnitsBars(
      bucketWindow(LEDGER, DECEMBER.window, 'day', OPTIONS),
    );
    expect(days.some(({isPartial}) => isPartial)).toBe(false);
  });

  it('stacks a longer bar from the light days up', () => {
    const [bar] = getUnitsBars(
      bucketWindow(LEDGER, DECEMBER.window, 'month', OPTIONS),
    );
    expect(bar.parts).toEqual([
      {tone: DAY_TONE.LIGHT, value: 1},
      {tone: DAY_TONE.MEDIUM, value: 7},
      {tone: DAY_TONE.HEAVY, value: 12},
    ]);
  });
});

describe('getSessions', () => {
  const idsOf = (filter: Omit<Parameters<typeof getSessions>[1], 'window'>) =>
    getSessions(LEDGER, {window: DECEMBER.window, ...filter}).map(
      ({sessionId}) => sessionId,
    );

  it('lists the newest first', () => {
    expect(idsOf({})).toEqual([
      'session-4',
      'session-3',
      'session-2',
      'session-1',
      'session-0',
    ]);
  });

  it('keeps those of a weekday, a drink or an hour', () => {
    expect(idsOf({weekday: 3})).toEqual([
      'session-4',
      'session-1',
      'session-0',
    ]);
    expect(idsOf({drinkKey: 'beer'})).toEqual(['session-2', 'session-0']);
    // Only live sessions carry a time of day.
    expect(idsOf({hour: 20})).toEqual(['session-4', 'session-0']);
    expect(idsOf({hour: 22})).toEqual([]);
  });
});

describe('the comparison', () => {
  const reference = (kind: Reference['kind']): Reference => ({
    kind,
    window: {start: 0, end: 30},
    comparable: {start: 0, end: 30},
    coveredFrom: undefined,
  });
  const previous = reference('previous');
  const yearBefore = reference('yearBefore');

  it('is the chosen one, with the other to switch to', () => {
    expect(pickReference({previous, yearBefore}, 'previous')).toEqual({
      reference: previous,
      other: yearBefore,
    });
    expect(pickReference({previous, yearBefore}, 'yearBefore')).toEqual({
      reference: yearBefore,
      other: previous,
    });
  });

  it('falls back to the one the history reaches', () => {
    expect(pickReference({previous}, 'yearBefore')).toEqual({
      reference: previous,
      other: undefined,
    });
    expect(pickReference({}, 'previous')).toEqual({
      reference: undefined,
      other: undefined,
    });
  });

  it('has only one for a year', () => {
    const options = {...OPTIONS, firstDay: toDayNumber('2020-01-01')};
    const references = getReferences(getPeriod('year', 0, options), options);
    expect(references.previous).toBeDefined();
    expect(references.yearBefore).toBeUndefined();
  });
});

describe('what a selected bar belongs to', () => {
  const periodOptions = {today: TODAY, weekStart: 1} as const;
  const firstDay = toDayNumber('2020-01-01');

  it('is other bars with another period or comparison', () => {
    const month = getPeriod('month', 0, {...periodOptions, firstDay});
    const {previous, yearBefore} = getReferences(month, {
      ...periodOptions,
      firstDay,
    });
    const keys = [
      getChartKey(month, previous),
      getChartKey(month, yearBefore),
      getChartKey(month, undefined),
      getChartKey(
        getPeriod('month', -1, {...periodOptions, firstDay}),
        previous,
      ),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is other bars once a history is long enough for quarters', () => {
    // Both begin on the first day of the same January.
    const start = toDayNumber('2024-01-10');
    const [before, after] = ['2026-12-31', '2027-01-01'].map(today =>
      getPeriod('all', 0, {
        ...periodOptions,
        today: toDayNumber(today),
        firstDay: start,
      }),
    );
    expect([before.grain, after.grain]).toEqual(['month', 'quarter']);
    expect(before.window.start).toBe(after.window.start);
    expect(getChartKey(before, undefined)).not.toBe(
      getChartKey(after, undefined),
    );
  });
});

describe('patterns', () => {
  it('waits for two weeks and three days with drinks', () => {
    const summary = summarizeWindow(LEDGER, DECEMBER.window, OPTIONS);
    expect(hasWeekdayPattern(DECEMBER, summary)).toBe(true);
    expect(hasWeekdayPattern(DECEMBER, {...summary, trackedDays: 13})).toBe(
      false,
    );
    expect(hasWeekdayPattern(DECEMBER, {...summary, drinkingDays: 2})).toBe(
      false,
    );
  });

  it('waits for five live sessions, and finds the busiest three hours', () => {
    const hours = hoursOfDay(LEDGER, DECEMBER.window);
    expect(hasHourPattern(hours)).toBe(false);
    expect(hasHourPattern({...hours, sessions: 5})).toBe(true);
    expect(getBusiestHours(hours)).toEqual({
      fromHour: 19,
      toHour: 22,
      share: 1,
    });
  });
});

describe('labels under the bars', () => {
  const text: AxisText = {
    weekday: day => `w${day}`,
    dayOfMonth: day => new Date(day * 86400000).getUTCDate(),
    monthInitial: day => `m${new Date(day * 86400000).getUTCMonth() + 1}`,
    shortMonth: day => `M${new Date(day * 86400000).getUTCMonth() + 1}`,
    year: day => String(new Date(day * 86400000).getUTCFullYear()),
  };
  const labelsOf = (kind: PeriodKind, firstDay = '2024-11-20') => {
    const options = {...OPTIONS, firstDay: toDayNumber(firstDay)};
    const period = getPeriod(kind, 0, options);
    return getAxis(
      period,
      bucketWindow(LEDGER, period.window, period.grain, OPTIONS),
      text,
    );
  };

  it('numbers every seventh day of a month', () => {
    expect(labelsOf('month').labels.map(label => label.text)).toEqual([
      '1',
      '8',
      '15',
      '22',
      '29',
    ]);
  });

  it('names a month under the week it begins in', () => {
    expect(labelsOf('halfYear').labels).toEqual([
      {index: 0, text: 'M7'},
      {index: 4, text: 'M8'},
      {index: 9, text: 'M9'},
      {index: 13, text: 'M10'},
      {index: 17, text: 'M11'},
      {index: 22, text: 'M12'},
    ]);
  });

  it('names a year once in the whole history', () => {
    expect(labelsOf('all').labels).toEqual([
      {index: 0, text: '2024'},
      {index: 2, text: '2025'},
      {index: 14, text: '2026'},
    ]);
  });

  it('names the months of a history that is still short', () => {
    const {labels, labelAnchor} = labelsOf('all', '2026-10-20');
    expect(labels.map(label => label.text)).toEqual(['m10', 'm11', 'm12']);
    expect(labelAnchor).toBe('center');
  });

  it('has one for each day of a week and month of a year', () => {
    expect(labelsOf('week').labels).toHaveLength(7);
    expect(labelsOf('year').labels).toHaveLength(12);
  });
});
