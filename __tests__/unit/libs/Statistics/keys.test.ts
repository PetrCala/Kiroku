import {eachDayOfInterval, endOfDay, format} from 'date-fns';
import {
  dayKeysInRange,
  monthKeysInRange,
  weekKeysInRange,
  yearKeysInRange,
} from '@libs/Statistics/overview';

const endOfThe = (year: number, month: number, day: number) =>
  new Date(year, month, day, 23, 59, 59, 999);

describe('dayKeysInRange', () => {
  it('has each day once, whatever the clocks do', () => {
    const keys = dayKeysInRange(new Date(2026, 0, 1), endOfThe(2026, 11, 31));
    expect(keys).toHaveLength(365);
    expect(new Set(keys).size).toBe(365);
    expect(keys.at(0)).toBe('2026-01-01');
    expect(keys.at(-1)).toBe('2026-12-31');
  });

  // On some of them the clocks go forward at midnight, so the day starts at
  // 01:00: 6 September in Santiago, 24 April in Cairo.
  it('ends on the last day, whichever it is', () => {
    const start = new Date(2026, 0, 1);
    eachDayOfInterval({start, end: new Date(2026, 11, 31)}).forEach(day => {
      const lastDay = format(day, 'yyyy-MM-dd');
      [day, endOfDay(day)].forEach(end =>
        expect(dayKeysInRange(start, end).at(-1)).toBe(lastDay),
      );
      expect(dayKeysInRange(day, day)).toEqual([lastDay]);
    });
  });

  it('is empty when the range ends before it starts', () => {
    expect(dayKeysInRange(new Date(2026, 5, 2), endOfThe(2026, 5, 1))).toEqual(
      [],
    );
  });
});

describe('longer periods', () => {
  it('has both weeks of a range across two, by their ISO year', () => {
    // 28 December 2026 to 3 January 2027 is the last week of 2026.
    expect(
      weekKeysInRange(new Date(2026, 11, 27), endOfThe(2027, 0, 4)),
    ).toEqual(['2026-W52', '2026-W53', '2027-W01']);
  });

  it('has every month from a day the others lack', () => {
    expect(
      monthKeysInRange(new Date(2026, 0, 31), endOfThe(2026, 4, 1)),
    ).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']);
  });

  it('has every year from a day the others lack', () => {
    expect(
      yearKeysInRange(new Date(2024, 1, 29), endOfThe(2026, 0, 1)),
    ).toEqual(['2024', '2025', '2026']);
  });
});
