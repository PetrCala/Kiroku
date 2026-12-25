import {cs} from 'date-fns/locale/cs';
import {enUS} from 'date-fns/locale/en-US';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type * as TimezoneUtils from '@libs/TimezoneUtils';
import {formatPlusDate, getTrialEnd} from '@screens/Settings/Plus/plusTexts';

jest.mock('@libs/TimezoneUtils', () => ({
  ...jest.requireActual<typeof TimezoneUtils>('@libs/TimezoneUtils'),
  getDeviceTimezone: jest.fn(() => 'Europe/Prague'),
}));

const NOW = Date.UTC(2026, 11, 25, 12);

beforeEach(() => {
  jest.mocked(getDeviceTimezone).mockReturnValue('Europe/Prague');
});

describe('formatPlusDate', () => {
  it('says the day it is where they are', () => {
    // Half past eleven at night in London is the next day in Prague.
    const time = Date.UTC(2027, 0, 7, 23, 30);
    expect(formatPlusDate(time, NOW, enUS)).toBe('8 January');
    expect(formatPlusDate(time, NOW, cs)).toBe('8. ledna');
    jest.mocked(getDeviceTimezone).mockReturnValue('America/New_York');
    expect(formatPlusDate(time, NOW, enUS)).toBe('7 January');
  });

  it('says the year when it is a long way off', () => {
    expect(formatPlusDate(Date.UTC(2028, 0, 8, 12), NOW, enUS)).toBe(
      '8 January 2028',
    );
  });
});

describe('getTrialEnd', () => {
  it.each([
    ['14 days', {unit: 'day', count: 14}, Date.UTC(2027, 0, 8, 12)],
    ['2 weeks', {unit: 'week', count: 2}, Date.UTC(2027, 0, 8, 12)],
    ['1 month', {unit: 'month', count: 1}, Date.UTC(2027, 0, 25, 12)],
    ['1 year', {unit: 'year', count: 1}, Date.UTC(2027, 11, 25, 12)],
  ] as const)('is %s later at the same time', (_name, period, end) => {
    expect(getTrialEnd(period, NOW)).toBe(end);
  });

  it('keeps the clock time when the clocks change in between', () => {
    // 23:30 in Prague, in winter time and then in summer time.
    const start = Date.UTC(2026, 2, 20, 22, 30);
    expect(getTrialEnd({unit: 'day', count: 14}, start)).toBe(
      Date.UTC(2026, 3, 3, 21, 30),
    );
  });

  it('ends a month from the 31st on the last day there is', () => {
    const start = Date.UTC(2027, 0, 31, 12);
    expect(getTrialEnd({unit: 'month', count: 1}, start)).toBe(
      Date.UTC(2027, 1, 28, 12),
    );
  });
});
