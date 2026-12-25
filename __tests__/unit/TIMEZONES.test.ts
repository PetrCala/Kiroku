/**
 * @jest-environment node
 *
 * Compares the app's own list of timezones with the ones this runtime knows. A
 * failure after an update of Bun or Node means IANA has something new: add the
 * names it prints to `src/TIMEZONES.ts`.
 */
import {isValidTimezone} from '@libs/TimezoneUtils';
import {getUtcOffset} from '@libs/ZonedTime';
import TIMEZONES, {timezoneBackwardMap} from '@src/TIMEZONES';

/**
 * In the list, but newer than the timezone data of a runtime the suite runs on.
 * America/Coyhaique (2025b): Node 24.2, which `npm run test:jest` uses, has 2025a.
 */
const NEWER_THAN_SOME_RUNTIMES = ['America/Coyhaique'];

/** `Etc/GMT+5` and the like: a fixed offset, not a place to pick from a list. */
const FIXED_OFFSET = /^Etc\/GMT[+-]\d+$/;

const DAY = 24 * 60 * 60 * 1000;

const listed = new Set<string>(TIMEZONES);
const mapped = Object.entries(timezoneBackwardMap);

describe('TIMEZONES', () => {
  it('lists each name once', () => {
    expect(TIMEZONES).toHaveLength(listed.size);
  });

  it('or its map has every timezone the runtime knows', () => {
    const missingNames = Intl.supportedValuesOf('timeZone').filter(
      name =>
        !listed.has(name) &&
        !(name in timezoneBackwardMap) &&
        !FIXED_OFFSET.test(name),
    );
    expect({missingNames}).toEqual({missingNames: []});
  });

  it('has only names the runtime takes', () => {
    const refusedNames = TIMEZONES.filter(
      name =>
        !isValidTimezone(name) && !NEWER_THAN_SOME_RUNTIMES.includes(name),
    );
    expect({refusedNames}).toEqual({refusedNames: []});
  });
});

describe('timezoneBackwardMap', () => {
  it('leads to names in the list', () => {
    const wrong = mapped.filter(([, target]) => !listed.has(target));
    expect(wrong).toEqual([]);
  });

  it('has no name that is in the list itself', () => {
    const wrong = mapped.filter(([name]) => listed.has(name));
    expect(wrong).toEqual([]);
  });

  it('leads to a timezone with the same clock, every day from 2020 to 2030', () => {
    const from = Date.UTC(2020, 0, 1);
    const days = Array.from({length: 11 * 365}, (_, i) => from + i * DAY);
    const wrong = mapped.filter(([name, target]) =>
      days.some(ts => getUtcOffset(ts, name) !== getUtcOffset(ts, target)),
    );
    expect(wrong).toEqual([]);
  });

  it('knows the names that got a new one since 2020', () => {
    expect(timezoneBackwardMap['America/Godthab']).toBe('America/Nuuk');
    expect(timezoneBackwardMap['Europe/Kiev']).toBe('Europe/Kyiv');
    expect(timezoneBackwardMap['Pacific/Enderbury']).toBe('Pacific/Kanton');
  });
});
