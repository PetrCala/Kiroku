import formatShortTime from '@libs/NotificationCenter/formatShortTime';
import type {ShortTimeContext} from '@libs/NotificationCenter/formatShortTime';
import {translate} from '@libs/Localize';
import CONST from '@src/CONST';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const at = (iso: string) => new Date(iso).getTime();
// A Tuesday.
const NOW = at('2026-12-22T21:40:00+01:00');

function short(
  timestamp: number,
  preferredLocale: ShortTimeContext['preferredLocale'],
  {
    now = NOW,
    timezone = 'Europe/Prague',
  }: {now?: number; timezone?: SelectedTimezone} = {},
) {
  return formatShortTime(timestamp, {
    now,
    timezone,
    preferredLocale,
    translate: ((key: 'homeScreen.banners.lastSession.yesterday') =>
      translate(preferredLocale, key)) as ShortTimeContext['translate'],
  });
}
const en = (timestamp: number, options?: Parameters<typeof short>[2]) =>
  short(timestamp, CONST.LOCALES.EN, options);
const cs = (timestamp: number, options?: Parameters<typeof short>[2]) =>
  short(timestamp, CONST.LOCALES.CS_CZ, options);

describe('formatShortTime', () => {
  it.each([
    // The device's clock may be behind, and nothing has just come "0 min" ago.
    ['a minute ahead of this clock', NOW + MINUTE, '1 min', '1 min'],
    ['now', NOW, '1 min', '1 min'],
    ['35 minutes', NOW - 35 * MINUTE, '35 min', '35 min'],
    ['a second short of an hour', NOW - HOUR + 1000, '59 min', '59 min'],
    ['an hour', NOW - HOUR, '1 h', '1 h'],
    ['3 hours', NOW - 3 * HOUR, '3 h', '3 h'],
    ['23 hours, over midnight', NOW - 23 * HOUR, '23 h', '23 h'],
    ['a second short of 24', NOW - 24 * HOUR + 1000, '23 h', '23 h'],
    ['24 hours', NOW - 24 * HOUR, 'Yesterday', 'Včera'],
    [
      'the start of yesterday',
      at('2026-12-21T00:00:00+01:00'),
      'Yesterday',
      'Včera',
    ],
    ['the end of two days ago', at('2026-12-20T23:59:59+01:00'), 'Sun', 'Ne'],
    ['a Saturday', at('2026-12-19T12:00:00+01:00'), 'Sat', 'So'],
    ['6 days', at('2026-12-16T00:00:00+01:00'), 'Wed', 'St'],
    ['7 days', at('2026-12-15T23:59:59+01:00'), '15 Dec', '15. 12.'],
    ['last week', at('2026-12-14T12:00:00+01:00'), '14 Dec', '14. 12.'],
    ['January', at('2026-01-01T00:00:00+01:00'), '1 Jan', '1. 1.'],
    [
      'last year',
      at('2025-12-31T23:59:59+01:00'),
      '31 Dec 2025',
      '31. 12. 2025',
    ],
  ])('%s', (_name, timestamp, english, czech) => {
    expect(en(timestamp)).toBe(english);
    expect(cs(timestamp)).toBe(czech);
  });

  it("goes by the reader's days", () => {
    // 23:30 on Sunday in Prague, half past seven on Monday in Tokyo.
    const timestamp = at('2026-12-20T23:30:00+01:00');
    expect(en(timestamp)).toBe('Sun');
    expect(en(timestamp, {timezone: 'Asia/Tokyo'})).toBe('Mon');
    // In New York "now" is still a Tuesday, and that was a Sunday afternoon.
    expect(en(timestamp, {timezone: 'America/New_York'})).toBe('Sun');
  });

  it("goes by the reader's year", () => {
    const timestamp = at('2026-01-01T00:30:00+01:00');
    expect(en(timestamp)).toBe('1 Jan');
    expect(en(timestamp, {timezone: 'America/New_York'})).toBe('31 Dec 2025');
  });

  it('keeps the weekday across New Year', () => {
    const now = at('2027-01-02T12:00:00+01:00');
    expect(en(at('2026-12-29T12:00:00+01:00'), {now})).toBe('Tue');
    expect(en(at('2026-12-26T12:00:00+01:00'), {now})).toBe('26 Dec 2026');
  });

  it('still has a form on the day clocks go back', () => {
    // 00:00 to 24:30 later is one calendar day of 25 hours.
    const now = at('2026-10-25T23:45:00+01:00');
    expect(en(at('2026-10-25T00:00:00+02:00'), {now})).toBe('24 h');
  });
});
