/**
 * What the suite relies on in the `jest` object. Bun brings its own, which
 * jest/bun/jestApi.ts brings in line. The same tests pass under Jest.
 */
import type * as Store from 'idb-keyval';
import type {useState} from 'react';
import type * as Counter from '../fixtures/moduleRegistry/counter';
import type * as ImportsCounter from '../fixtures/moduleRegistry/importsCounter';

const loadCounter = () =>
  require<typeof Counter>('../fixtures/moduleRegistry/counter').default;
const loadImporter = () =>
  require<typeof ImportsCounter>('../fixtures/moduleRegistry/importsCounter');
const loadReact = () => require<{useState: typeof useState}>('react');
const loadStore = () => require<typeof Store>('idb-keyval');

beforeEach(() => {
  jest.resetModules();
});

describe('isolateModules', () => {
  it('loads new copies inside, and gives the outer ones back', () => {
    const outer = loadCounter();
    const outerReact = loadReact();
    outer.count = 1;

    jest.isolateModules(() => {
      expect(loadCounter()).not.toBe(outer);
      expect(loadCounter().count).toBe(0);
      expect(loadReact()).not.toBe(outerReact);
    });

    expect(loadCounter()).toBe(outer);
    expect(loadCounter().count).toBe(1);
    expect(loadReact()).toBe(outerReact);
  });

  it('gives the outer copies to a module that is first loaded afterwards', () => {
    const outer = loadCounter();
    const outerReact = loadReact();

    jest.isolateModules(() => {
      loadImporter();
    });

    expect(loadImporter().counter).toBe(outer);
    expect(loadImporter().useState).toBe(outerReact.useState);
  });

  it('gives them back after a callback that throws', () => {
    const outer = loadCounter();

    expect(() =>
      jest.isolateModules(() => {
        loadCounter();
        throw new Error('from the callback');
      }),
    ).toThrow('from the callback');

    expect(loadCounter()).toBe(outer);
  });

  it('does the same for an async callback', async () => {
    const outer = loadCounter();

    await jest.isolateModulesAsync(async () => {
      await Promise.resolve();
      expect(loadCounter()).not.toBe(outer);
    });

    expect(loadCounter()).toBe(outer);
    expect(loadImporter().counter).toBe(outer);
  });

  it('loses the outer copies to a resetModules inside', () => {
    const outer = loadCounter();

    jest.isolateModules(() => {
      jest.resetModules();
    });

    expect(loadCounter()).not.toBe(outer);
  });

  it('keeps nothing back from a later resetModules', () => {
    const outer = loadCounter();
    jest.isolateModules(() => {});
    jest.resetModules();

    expect(loadCounter()).not.toBe(outer);
    expect(loadImporter().counter).toBe(loadCounter());
  });

  it('refuses to be nested', () => {
    expect(() =>
      jest.isolateModules(() => {
        jest.isolateModules(() => {});
      }),
    ).toThrow('cannot be nested');
  });

  it('leaves a mock from inside in place', () => {
    loadCounter();

    jest.isolateModules(() => {
      jest.doMock('../fixtures/moduleRegistry/counter', () => ({
        default: {count: 'mock'},
      }));
      expect(loadCounter().count).toBe('mock');
    });

    expect(loadCounter().count).toBe('mock');
    jest.dontMock('../fixtures/moduleRegistry/counter');
  });
});

describe('dontMock and unmock', () => {
  // This package has one file for `import` and another for `require`.
  it.each(['dontMock', 'unmock'] as const)(
    '%s brings back both files of a package',
    name => {
      jest.doMock('idb-keyval', () => ({createStore: 'mock'}));
      expect(loadStore().createStore).toBe('mock');
      expect(loadImporter().createStore).toBe('mock');

      jest[name]('idb-keyval');
      jest.resetModules();

      expect(loadStore().createStore).toEqual(expect.any(Function));
      expect(loadImporter().createStore).toEqual(expect.any(Function));
    },
  );
});

describe('fake timer functions under real timers', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.useRealTimers();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('warn that they do nothing', async () => {
    jest.advanceTimersByTime(1000);
    jest.runAllTimers();
    jest.runOnlyPendingTimers();
    await jest.advanceTimersByTimeAsync(1000);

    expect(warn).toHaveBeenCalledTimes(4);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('the timers APIs are not replaced'),
    );
  });

  it('count no timers', () => {
    expect(jest.getTimerCount()).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('stay silent when they only clear', () => {
    jest.clearAllTimers();
    expect(warn).not.toHaveBeenCalled();
  });

  it('stay silent once the timers are fake', () => {
    jest.useFakeTimers();
    const callback = jest.fn();
    setTimeout(callback, 1000);
    jest.advanceTimersByTime(1000);
    jest.useRealTimers();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });
});
