/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */
import {
  finishPeriod,
  getComparedPeople,
  getGroupReference,
  getPeriodOptions,
  getStatisticsRange,
  reachesBackTo,
} from '@libs/GroupStatistics';
import {getPeriod, toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {DayWindow, ReferenceKind} from '@libs/Statistics/ledger';
import type {WeekStart} from '@libs/Statistics/types';
import type {
  GroupStatisticsPeriodKind,
  GroupStatisticsPerson,
} from '@src/types/onyx';
import {buildGroup, KUBA, ME, TERKA} from '../../../utils/groupFixtures';
import {
  buildGroupStatistics,
  drinker,
  FRIENDS,
} from '../../../utils/groupStatisticsFixtures';

const KINDS: GroupStatisticsPeriodKind[] = [
  'week',
  'month',
  'halfYear',
  'year',
];

const keys = ({start, end}: DayWindow) => [toDayKey(start), toDayKey(end)];

function optionsOf(
  people?: Record<string, GroupStatisticsPerson>,
  {
    until = '2026-12-24',
    weekStart = 1,
  }: {until?: string; weekStart?: WeekStart} = {},
) {
  return getPeriodOptions({
    today: toDayNumber(until),
    weekStart,
    people:
      people &&
      getComparedPeople({
        statistics: buildGroupStatistics({until, people}),
        group: buildGroup({shares_statistics: 'amounts'}),
        userID: ME,
        friends: FRIENDS,
      }),
  });
}

describe('how far back a group goes', () => {
  const known = drinker({'2026-12-10': 1}, {from: '2026-12-10'});

  it('is as far as whoever began first', () => {
    const options = optionsOf({
      [ME]: known,
      [KUBA]: drinker({'2026-10-20': 1}, {from: '2026-10-20'}),
    });
    expect(getPeriod('month', 0, options).hasPrevious).toBe(true);
    expect(getPeriod('month', -1, options).hasPrevious).toBe(true);
    expect(getPeriod('month', -2, options).hasPrevious).toBe(false);
  });

  it.each<[string, Record<string, GroupStatisticsPerson> | undefined]>([
    ['nobody has answered yet', undefined],
    ['somebody may have begun earlier', {[ME]: known, [KUBA]: drinker({})}],
  ])('is not known while %s, so there is always more', (_, people) => {
    const options = optionsOf(people);
    KINDS.forEach(kind => {
      expect(getPeriod(kind, -30, options).hasPrevious).toBe(true);
      const reference = getGroupReference(
        getPeriod(kind, 0, options),
        'yearBefore',
        options,
      );
      expect(reference).toBeDefined();
      expect(reference?.coveredFrom).toBeUndefined();
    });
  });

  it('is nowhere when nobody has begun', () => {
    const options = optionsOf({
      [ME]: {shares: 'amounts', from: '2026-12-25'},
      [KUBA]: {shares: 'month'},
    });
    const period = getPeriod('month', 0, options);
    expect(period.hasPrevious).toBe(false);
    expect(getGroupReference(period, 'previous', options)).toBeUndefined();
  });

  it('does not go by somebody who only compares months', () => {
    const options = optionsOf({[ME]: known, [TERKA]: {shares: 'month'}});
    expect(options.firstDay).toBe(toDayNumber('2026-12-10'));
  });
});

describe('what a period is compared with', () => {
  const compare = (
    until: string,
    kind: GroupStatisticsPeriodKind,
    offset = 0,
    comparison: ReferenceKind = 'previous',
    weekStart: WeekStart = 1,
  ) => {
    const options = optionsOf(undefined, {until, weekStart});
    const period = getPeriod(kind, offset, options);
    const reference = getGroupReference(period, comparison, options);
    return [
      keys(period.elapsed),
      reference ? keys(reference.comparable) : undefined,
    ];
  };

  it('is as many days of the one before', () => {
    expect(compare('2026-12-24', 'month')).toEqual([
      ['2026-12-01', '2026-12-24'],
      ['2026-11-01', '2026-11-24'],
    ]);
    expect(compare('2026-12-24', 'month', 0, 'yearBefore')).toEqual([
      ['2026-12-01', '2026-12-24'],
      ['2025-12-01', '2025-12-24'],
    ]);
  });

  it('is all of February on 31 March, a leap day included', () => {
    expect(compare('2026-03-31', 'month')[1]).toEqual([
      '2026-02-01',
      '2026-02-28',
    ]);
    expect(compare('2028-03-31', 'month')[1]).toEqual([
      '2028-02-01',
      '2028-02-29',
    ]);
    expect(compare('2028-02-29', 'month', 0, 'yearBefore')[1]).toEqual([
      '2027-02-01',
      '2027-02-28',
    ]);
  });

  it('goes over the turn of the year', () => {
    expect(compare('2027-01-03', 'month')[1]).toEqual([
      '2026-12-01',
      '2026-12-03',
    ]);
    expect(compare('2027-01-01', 'week')).toEqual([
      ['2026-12-28', '2027-01-01'],
      ['2026-12-21', '2026-12-25'],
    ]);
    expect(compare('2027-01-01', 'year')[1]).toEqual([
      '2026-01-01',
      '2026-01-01',
    ]);
  });

  it('goes by weeks from the first day of the week of the user', () => {
    expect(compare('2026-12-24', 'week', 0, 'previous', 0)).toEqual([
      ['2026-12-20', '2026-12-24'],
      ['2026-12-13', '2026-12-17'],
    ]);
    expect(compare('2026-12-24', 'week', 0, 'previous', 1)[0]).toEqual([
      '2026-12-21',
      '2026-12-24',
    ]);
  });

  it('is the whole month before on the 1st, as it will be on the 2nd', () => {
    const november = [
      ['2026-11-01', '2026-11-30'],
      ['2026-10-01', '2026-10-31'],
    ];
    expect(compare('2026-11-30', 'month')).toEqual(november);
    expect(compare('2026-12-01', 'month', -1)).toEqual(november);
  });

  it('knows a period that is over from one that runs', () => {
    const last = getPeriod(
      'month',
      0,
      optionsOf(undefined, {until: '2026-11-30'}),
    );
    expect(last.isCurrent).toBe(true);
    expect(finishPeriod(last)).toEqual({...last, isCurrent: false});
    const running = getPeriod('month', 0, optionsOf());
    expect(finishPeriod(running)).toBe(running);
  });
});

describe('which days to ask for', () => {
  const range = (
    until: string,
    kind: GroupStatisticsPeriodKind,
    offset = 0,
    comparison: ReferenceKind = 'previous',
  ) => {
    const options = optionsOf(undefined, {until});
    const {needed, wanted} = getStatisticsRange(
      getPeriod(kind, offset, options),
      comparison,
      options,
    );
    return [toDayKey(needed), toDayKey(wanted)];
  };

  it('needs the period before, and the 31 days in which somebody may be quiet', () => {
    expect(range('2026-12-24', 'month')).toEqual(['2026-10-31', '2026-10-01']);
    expect(range('2026-12-24', 'month', -1)).toEqual([
      '2026-10-01',
      '2026-08-31',
    ]);
    expect(range('2026-12-24', 'week')).toEqual(['2026-11-20', '2026-11-13']);
    expect(range('2026-12-24', 'halfYear')).toEqual([
      '2025-12-29',
      '2025-06-30',
    ]);
    expect(range('2026-12-24', 'year')).toEqual(['2025-01-01', '2024-01-01']);
  });

  it('needs the period it is compared with when that is earlier', () => {
    expect(range('2026-12-24', 'month', 0, 'yearBefore')).toEqual([
      '2025-12-01',
      '2025-11-01',
    ]);
    expect(range('2026-12-24', 'week', 0, 'yearBefore')).toEqual([
      '2025-12-22',
      '2025-12-15',
    ]);
  });

  it.each(KINDS)('has the next %s back there before it is on screen', kind => {
    (['previous', 'yearBefore'] as const).forEach(comparison => {
      for (let offset = 0; offset > -60; offset -= 1) {
        const [neededNow, wanted] = range(
          '2026-12-24',
          kind,
          offset,
          comparison,
        );
        const [neededNext] = range('2026-12-24', kind, offset - 1, comparison);
        expect(wanted).toBe(neededNext);
        expect(wanted < neededNow).toBe(true);
        // The spec (7.4) asks for the start of the period two before.
        const {window} = getPeriod(kind, offset - 2, optionsOf(undefined));
        expect(wanted <= toDayKey(window.start)).toBe(true);
      }
    });
  });

  it('is enough once it goes back that far, or everybody is all here', () => {
    const reaches = (
      people: Record<string, GroupStatisticsPerson>,
      day: string,
    ) =>
      reachesBackTo(
        buildGroupStatistics({since: '2026-10-01', people}),
        toDayNumber(day),
      );
    const open = drinker({'2026-10-05': 1});
    const known = drinker({'2026-10-05': 1}, {from: '2026-10-05'});
    expect(reaches({[ME]: open}, '2026-10-01')).toBe(true);
    expect(reaches({[ME]: open}, '2026-09-30')).toBe(false);
    expect(reaches({[ME]: known, [KUBA]: open}, '2026-09-30')).toBe(false);
    expect(
      reaches({[ME]: known, [KUBA]: {shares: 'month'}}, '2020-01-01'),
    ).toBe(true);
    expect(reachesBackTo(undefined, toDayNumber('2026-12-01'))).toBe(false);
  });
});
