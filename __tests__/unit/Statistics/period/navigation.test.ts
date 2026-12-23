/** Moving through periods: another length opens at the same place in time. */
import {getPeriod, toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {PeriodKind, PeriodOptions} from '@libs/Statistics/ledger';
import {
  getAnchorOf,
  getOffsetOf,
  getPeriodAt,
} from '@screens/Statistics/period/navigation';
import {
  getKindOfPreset,
  PERIOD_KINDS,
  PRESET_BY_KIND,
} from '@screens/Statistics/period/periodKinds';

const OPTIONS: PeriodOptions = {
  today: toDayNumber('2026-12-23'),
  weekStart: 1,
  firstDay: toDayNumber('2020-03-05'),
};

const describePeriod = (kind: PeriodKind, anchor: number | undefined) => {
  const {window, offset} = getPeriodAt(kind, anchor, OPTIONS);
  return [offset, toDayKey(window.start), toDayKey(window.end)];
};

it('finds the offset of every period from its own days', () => {
  (['week', 'month', 'halfYear', 'year'] as const).forEach(kind => {
    [0, -1, -2, -5].forEach(offset => {
      const {window} = getPeriod(kind, offset, OPTIONS);
      const found = [window.start, window.end].map(day =>
        getOffsetOf(kind, day, OPTIONS),
      );
      expect(found.map(value => value + 0)).toEqual([offset, offset]);
    });
  });
});

it('opens another length at the place on screen', () => {
  const november = getPeriod('month', -1, OPTIONS);
  const anchor = getAnchorOf(november);
  expect(describePeriod('year', anchor)).toEqual([
    0,
    '2026-01-01',
    '2026-12-31',
  ]);
  expect(describePeriod('month', anchor)).toEqual([
    -1,
    '2026-11-01',
    '2026-11-30',
  ]);
  expect(describePeriod('week', anchor)).toEqual([
    -3,
    '2026-11-30',
    '2026-12-06',
  ]);
});

it('stays on the current period when that is what is on screen', () => {
  const anchor = getAnchorOf(getPeriod('year', 0, OPTIONS));
  expect(anchor).toBeUndefined();
  expect(describePeriod('week', anchor)[0]).toBe(0);
});

it('remembers the length in the old filter, and opens a custom range as a month', () => {
  PERIOD_KINDS.forEach(kind =>
    expect(getKindOfPreset(PRESET_BY_KIND[kind])).toBe(kind),
  );
  expect(getKindOfPreset('Custom')).toBe('month');
  expect(getKindOfPreset(undefined)).toBe('month');
});
