/**
 * @jest-environment node
 *
 * An engine doesn't have to take back the name it reports for the device, and
 * two engines don't have to know the same spellings. The runtime of this test
 * takes nearly every name there is, so narrower engines are stood in for by a
 * stub: a fixed list of names, a `RangeError` for anything else, and a device
 * timezone that need not be on the list.
 */

import {
  getCanonicalTimezone,
  getDeviceTimezone,
  isValidTimezone,
  sanitizeTimezone,
} from '@libs/TimezoneUtils';
import type * as TimezoneUtilsModuleType from '@libs/TimezoneUtils';

type TimezoneUtilsModule = typeof TimezoneUtilsModuleType;

const realDateTimeFormat = Intl.DateTimeFormat;

function installEngine(deviceName: string | undefined, knownNames: string[]) {
  Intl.DateTimeFormat = function DateTimeFormat(
    _locales?: string | string[],
    options?: Intl.DateTimeFormatOptions,
  ) {
    const requested = options?.timeZone;
    if (requested !== undefined && !knownNames.includes(requested)) {
      throw new RangeError('Incorrect timeZone information provided');
    }
    return {
      resolvedOptions: () => ({timeZone: requested ?? deviceName}),
      formatToParts: () => [],
    };
  } as unknown as typeof Intl.DateTimeFormat;
}

/** The module keeps what it learned about an engine, so each stub needs its own. */
function loadModule(): TimezoneUtilsModule {
  let loaded: TimezoneUtilsModule | undefined;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
    loaded = require('@libs/TimezoneUtils') as TimezoneUtilsModule;
  });
  if (!loaded) {
    throw new Error('@libs/TimezoneUtils failed to load');
  }
  return loaded;
}

afterEach(() => {
  Intl.DateTimeFormat = realDateTimeFormat;
});

describe('getCanonicalTimezone', () => {
  it.each([
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['Europe/Kiev', 'Europe/Kyiv'],
    ['GMT', 'Etc/UTC'],
    ['UTC', 'Etc/UTC'],
    ['Europe/Prague', 'Europe/Prague'],
    // Fixed offsets have no other name. They stay what they are.
    ['Etc/GMT+5', 'Etc/GMT+5'],
  ])('%s is %s', (name, canonicalName) => {
    expect(getCanonicalTimezone(name)).toBe(canonicalName);
  });

  it.each(['constructor', '__proto__', 'toString', 'Not/AZone'])(
    'gives %s back as it is',
    name => {
      expect(getCanonicalTimezone(name)).toBe(name);
    },
  );

  it.each([undefined, null, 42, {}])('is UTC for a stored %p', name => {
    expect(getCanonicalTimezone(name as string)).toBe('Etc/UTC');
  });
});

describe('getDeviceTimezone', () => {
  it.each([
    ['Europe/Prague', 'Europe/Prague'],
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['GMT', 'Etc/UTC'],
  ])('reports %s as %s', (deviceName, expected) => {
    installEngine(deviceName, [deviceName]);
    expect(loadModule().getDeviceTimezone()).toBe(expected);
  });

  it('follows the device while the app is open', () => {
    const knownNames = ['Europe/Prague', 'America/New_York'];
    installEngine('Europe/Prague', knownNames);
    const TimezoneUtils = loadModule();
    expect(TimezoneUtils.getDeviceTimezone()).toBe('Europe/Prague');

    installEngine('America/New_York', knownNames);
    expect(TimezoneUtils.getDeviceTimezone()).toBe('America/New_York');
  });

  it('stores the current name even where only the old one works', () => {
    installEngine('Europe/Kiev', ['Europe/Kiev', 'UTC']);
    expect(loadModule().getDeviceTimezone()).toBe('Europe/Kyiv');
  });

  it('is UTC when the engine refuses the name it reports', () => {
    installEngine('Mars/Base', ['UTC', 'Europe/Prague']);
    expect(loadModule().getDeviceTimezone()).toBe('Etc/UTC');
  });

  it('is UTC when the engine reports none', () => {
    installEngine(undefined, ['Etc/UTC']);
    expect(loadModule().getDeviceTimezone()).toBe('Etc/UTC');
  });

  it('is a place on UTC for an engine that knows places only', () => {
    installEngine('GMT', ['Africa/Abidjan']);
    expect(loadModule().getDeviceTimezone()).toBe('Africa/Abidjan');
  });

  it('does not throw when the engine always does', () => {
    Intl.DateTimeFormat = function DateTimeFormat() {
      throw new RangeError('Incorrect timeZone information provided');
    } as unknown as typeof Intl.DateTimeFormat;
    expect(loadModule().getDeviceTimezone()).toBe('Etc/UTC');
  });

  it('is a name this engine takes', () => {
    expect(isValidTimezone(getDeviceTimezone())).toBe(true);
  });
});

describe('sanitizeTimezone', () => {
  it("doesn't take an abbreviation that iOS only reads as something else", () => {
    // No error there: `CEST` goes by the device's clock and `AST` by Alaska's.
    installEngine('America/New_York', ['CEST', 'AST', 'EST', 'Etc/UTC']);
    const {isValidTimezone: isValid, sanitizeTimezone: sanitize} = loadModule();
    expect(sanitize('CEST')).toBe('Etc/UTC');
    expect(isValid('AST')).toBe(false);
    // This one is an IANA name.
    expect(isValid('EST')).toBe(true);
  });

  it('leaves a name alone that the engine takes, old or new', () => {
    expect(sanitizeTimezone('Asia/Tokyo')).toBe('Asia/Tokyo');
    expect(sanitizeTimezone('Asia/Calcutta')).toBe('Asia/Calcutta');
  });

  it('finds the old spelling for an engine that refuses the new one', () => {
    installEngine('Europe/Kiev', ['Europe/Kiev', 'America/Godthab', 'UTC']);
    const TimezoneUtils = loadModule();
    expect(TimezoneUtils.sanitizeTimezone('Europe/Kyiv')).toBe('Europe/Kiev');
    expect(TimezoneUtils.sanitizeTimezone('America/Nuuk')).toBe(
      'America/Godthab',
    );
  });

  it('finds the new spelling for an engine that refuses the old one', () => {
    installEngine('Asia/Kolkata', ['Asia/Kolkata', 'Etc/UTC']);
    const TimezoneUtils = loadModule();
    expect(TimezoneUtils.sanitizeTimezone('Asia/Calcutta')).toBe(
      'Asia/Kolkata',
    );
  });

  it('finds another old spelling when neither its own nor the new one works', () => {
    installEngine('Europe/Kiev', ['Europe/Kiev', 'UTC']);
    expect(loadModule().sanitizeTimezone('Europe/Uzhgorod')).toBe(
      'Europe/Kiev',
    );
  });

  it('is UTC under a name the engine takes when there is no other spelling', () => {
    installEngine('Europe/Prague', ['Europe/Prague', 'UTC']);
    const TimezoneUtils = loadModule();
    expect(TimezoneUtils.sanitizeTimezone('America/Coyhaique')).toBe('UTC');
    expect(TimezoneUtils.sanitizeTimezone('Etc/UTC')).toBe('UTC');
  });

  it.each([
    'Not/AZone',
    'GMT+2',
    'constructor',
    '',
    '   ',
    undefined,
    null,
    42,
  ])('is UTC for %p', name => {
    expect(isValidTimezone(name)).toBe(false);
    expect(sanitizeTimezone(name)).toBe('Etc/UTC');
  });

  it('tries a name out once', () => {
    installEngine('Europe/Kiev', ['Europe/Kiev', 'UTC']);
    const TimezoneUtils = loadModule();
    TimezoneUtils.sanitizeTimezone('Europe/Kyiv');

    Intl.DateTimeFormat = function DateTimeFormat() {
      throw new Error('asked again');
    } as unknown as typeof Intl.DateTimeFormat;
    expect(TimezoneUtils.sanitizeTimezone('Europe/Kyiv')).toBe('Europe/Kiev');
  });
});
