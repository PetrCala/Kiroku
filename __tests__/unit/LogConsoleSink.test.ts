/* eslint-disable no-underscore-dangle -- `__DEV__` is React Native's global */

import type LogType from '@libs/Log';

/**
 * The console is the only place `Log` writes to, and it does so on dev and
 * ad-hoc builds only. A native release bundle also deletes every
 * `console.debug`, so which console method a line takes is the difference
 * between an ad-hoc build that can be debugged and one that logs nothing.
 */
const mockIsInAdhoc = {value: false};

jest.mock('@src/CONFIG', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: new Proxy(
    {},
    {
      get: (_target, prop) =>
        prop === 'IS_IN_ADHOC' ? mockIsInAdhoc.value : undefined,
    },
  ),
}));

type Build = 'dev' | 'adhoc' | 'release';

const globals = global as unknown as Record<'__DEV__', boolean>;
const originalDev = globals.__DEV__;

function loadLog(build: Build): typeof LogType {
  mockIsInAdhoc.value = build === 'adhoc';
  globals.__DEV__ = build === 'dev';
  let log: typeof LogType | undefined;
  jest.isolateModules(() => {
    // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports
    log = (require('@libs/Log') as {default: typeof LogType}).default;
  });
  if (!log) {
    throw new Error('Log did not load');
  }
  return log;
}

const levels = (spy: jest.SpyInstance): string[] =>
  (spy.mock.calls as unknown[][]).map(call => String(call[0]).slice(0, 6));

function logEveryLevel(Log: typeof LogType): void {
  Log.info('routine startup chatter');
  Log.hmmm('something mildly odd');
  Log.warn('a warning worth reading in the field');
  Log.alert('[BootSplash] something got stuck', {}, false);
}

describe('Log console sink', () => {
  let warnSpy: jest.SpyInstance;
  let debugSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    globals.__DEV__ = originalDev;
    warnSpy.mockRestore();
    debugSpy.mockRestore();
  });

  // The web E2E reconnect specs read a `[Reconnect]` info line from the console.
  it('prints every level on console.debug on a dev build', () => {
    logEveryLevel(loadLog('dev'));

    expect(levels(debugSpy)).toEqual(['[info]', '[hmmm]', '[warn]', '[alrt]']);
    expect(levels(warnSpy)).toEqual([]);
  });

  it('surfaces warns and alerts through console.warn on an ad-hoc build, and leaves the chatty levels on console.debug', () => {
    logEveryLevel(loadLog('adhoc'));

    expect(levels(warnSpy)).toEqual(['[warn]', '[alrt]']);
    expect(levels(debugSpy)).toEqual(['[info]', '[hmmm]']);
  });

  it('prints nothing on any other build, and does not serialize the parameters', () => {
    const toJSON = jest.fn();
    const Log = loadLog('release');

    logEveryLevel(Log);
    Log.info('a line with a payload', false, {payload: {toJSON}});

    expect(levels(debugSpy)).toEqual([]);
    expect(levels(warnSpy)).toEqual([]);
    expect(toJSON).not.toHaveBeenCalled();
  });
});
