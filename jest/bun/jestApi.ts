/**
 * Brings Bun's `jest` object in line with Jest 29 where the suite can tell the
 * difference: module mocks, missing functions and fake timer defaults.
 */
import Module, {createRequire} from 'module';
import path from 'path';
import {keepModules, resolveImport} from './bunPlugin';
import {ROOT} from './paths';
import {resolvePlatformFile} from './platformResolver';

type Factory = () => unknown;
type JestFunction = (...args: unknown[]) => unknown;

const bunJest = jest as unknown as Record<string, JestFunction | undefined>;

/** One of Bun's own functions, before this file replaces it. */
function builtIn(name: string): JestFunction {
  const original = bunJest[name];
  if (!original) {
    throw new Error(`jest.${name} is gone from Bun; see jest/bun/jestApi.ts`);
  }
  return (...args) => original.apply(bunJest, args);
}

/**
 * The registry a mock's instance belongs to. As in Jest, a mock that was
 * created outside `isolateModules` is the same object inside it, and one
 * created inside is gone afterwards.
 */
let mainRegistry = Symbol('registry');
let currentRegistry = mainRegistry;

/**
 * Calls that mocked or unmocked a module inside `isolateModules`. They have to
 * be repeated on the way out, over the outer registry that comes back.
 */
const isolatedCalls: Array<() => void> = [];

function register(call: () => void) {
  call();
  if (currentRegistry !== mainRegistry) {
    isolatedCalls.push(call);
  }
}

/** The file that called `jest.mock`, for relative paths. */
function callerDirectory(): string {
  const frame = (new Error().stack ?? '')
    .split('\n')
    .slice(1)
    .find(line => !line.includes('jest/bun/jestApi') && /[(\s]\//.test(line));
  const file = frame?.match(/(\/.+?):\d+(:\d+)?\)?$/)?.[1];
  return file ? path.dirname(file) : process.cwd();
}

/**
 * Bun 1.5.0 answers `require()` of a mock marked `__esModule` with its
 * `default` alone (oven-sh/bun#48137). Handed over as a CommonJS module, the
 * mock arrives whole. Getters stay as they are, since Bun would read them once.
 */
function asCommonJSModule(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const hasGetter = Object.values(
    Object.getOwnPropertyDescriptors(value) as Record<
      string,
      PropertyDescriptor
    >,
  ).some(descriptor => 'get' in descriptor);
  if (
    hasGetter ||
    !Reflect.get(value, '__esModule') ||
    Reflect.get(value, 'default') === undefined
  ) {
    return value;
  }
  const holder = new Module('jest-mock');
  holder.exports = value;
  holder.loaded = true;
  return holder;
}

function keepInstance(factory: Factory): Factory {
  let instance: unknown;
  let registry: symbol | undefined;
  return () => {
    if (registry !== currentRegistry && registry !== mainRegistry) {
      instance = asCommonJSModule(factory());
      registry = currentRegistry;
    }
    return instance;
  };
}

const requireFromRoot = createRequire(path.join(ROOT, 'package.json'));

/**
 * The file `require` gets for a package whose `import` gets another one. Jest
 * always takes this one, so a mock has to cover both.
 */
function getRequiredTwin(specifier: string): string | undefined {
  try {
    const required = requireFromRoot.resolve(specifier);
    return path.isAbsolute(required) && required !== resolveImport(specifier)
      ? required
      : undefined;
  } catch {
    // Not installed, or an alias of the app's own code.
    return undefined;
  }
}

/** The path Bun knows a module by, and its twin's if it has one. */
function getTargets(specifier: string): [string, string?] {
  if (!specifier.startsWith('.')) {
    return [specifier, getRequiredTwin(specifier)];
  }
  const absolute = path.resolve(callerDirectory(), specifier);
  return [resolvePlatformFile(absolute) ?? absolute];
}

function wrapMock(name: 'mock' | 'doMock') {
  const mock = builtIn(name);
  const createMockFromModule = builtIn('createMockFromModule');
  const requireMock = builtIn('requireMock');
  bunJest[name] = (...args) => {
    const [specifier, factory, ...options] = args as [string, Factory?];
    const [target, twin] = getTargets(specifier);
    if (factory) {
      const shared = keepInstance(factory);
      register(() => mock(target, shared, ...options));
      if (twin) {
        register(() => mock(twin, shared, ...options));
      }
    } else if (specifier.startsWith('@actions/')) {
      // An automock of a package whose files import each other in a circle has
      // to be made before the package counts as mocked.
      const automock = createMockFromModule(specifier);
      register(() => mock(target, () => automock));
    } else {
      register(() => mock(target));
      if (twin) {
        register(() => mock(twin, () => requireMock(specifier)));
      }
    }
    return bunJest;
  };
}

function wrapUnmock(name: 'unmock' | 'dontMock') {
  const unmock = builtIn(name);
  bunJest[name] = specifier => {
    getTargets(specifier as string).forEach(
      target => target && register(() => unmock(target)),
    );
    return bunJest;
  };
}

function wrapRegistries() {
  const resetModules = builtIn('resetModules');
  bunJest.resetModules = () => {
    mainRegistry = Symbol('registry');
    currentRegistry = mainRegistry;
    keepModules(new Map());
    resetModules();
    return bunJest;
  };

  /** Starts an empty registry, and returns what brings the outer one back. */
  const isolate = () => {
    if (currentRegistry !== mainRegistry) {
      throw new Error(
        'isolateModules cannot be nested inside another isolateModules or isolateModulesAsync.',
      );
    }
    const outer = {...require.cache};
    const isolated = Symbol('isolated registry');
    isolatedCalls.length = 0;
    currentRegistry = isolated;
    keepModules(new Map());
    resetModules();
    return () => {
      if (currentRegistry !== isolated) {
        // The callback called `resetModules`, which drops the outer one too.
        return;
      }
      currentRegistry = mainRegistry;
      resetModules();
      // `require` looks here first. An `import` never does.
      Object.assign(require.cache, outer);
      keepModules(
        new Map(
          Object.entries(outer).map(([file, loaded]) => [
            file,
            loaded?.exports as unknown,
          ]),
        ),
      );
      isolatedCalls.forEach(call => call());
    };
  };
  bunJest.isolateModules = callback => {
    const leave = isolate();
    try {
      (callback as () => void)();
    } finally {
      leave();
    }
  };
  bunJest.isolateModulesAsync = async callback => {
    const leave = isolate();
    try {
      await (callback as () => Promise<void>)();
    } finally {
      leave();
    }
  };
}

/** What Jest 29 fakes by default. Bun leaves the last three real. */
const FAKED = [
  'Date',
  'hrtime',
  'performance',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'setImmediate',
  'clearImmediate',
  'queueMicrotask',
];
/** `fakeTimers.doNotFake` in jest.config.js. */
const DO_NOT_FAKE = ['nextTick'];

/** With real timers on, Jest warns and does nothing for these. Bun throws. */
const FAKE_ONLY = [
  'advanceTimersByTime',
  'advanceTimersByTimeAsync',
  'advanceTimersToNextTimer',
  'advanceTimersToNextTimerAsync',
  'clearAllTimers',
  'getTimerCount',
  'runAllTicks',
  'runAllTimers',
  'runAllTimersAsync',
  'runOnlyPendingTimers',
  'runOnlyPendingTimersAsync',
  'setSystemTime',
];

function wrapTimers() {
  let isFake = false;
  const startFaking = builtIn('useFakeTimers');
  const stopFaking = builtIn('useRealTimers');
  bunJest.useFakeTimers = options => {
    const {doNotFake = DO_NOT_FAKE, ...rest} = (options ?? {}) as {
      doNotFake?: string[];
    };
    isFake = true;
    startFaking({
      toFake: FAKED.filter(name => !doNotFake.includes(name)),
      ...rest,
    });
    return bunJest;
  };
  bunJest.useRealTimers = () => {
    isFake = false;
    stopFaking();
    return bunJest;
  };
  FAKE_ONLY.filter(name => bunJest[name]).forEach(name => {
    const run = builtIn(name);
    bunJest[name] = (...args) => {
      if (isFake) {
        return run(...args);
      }
      // Jest stays silent for this one, which cleanup code calls either way.
      if (name !== 'clearAllTimers') {
        // eslint-disable-next-line no-console
        console.warn(
          `jest.${name} was called but the timers APIs are not replaced with fake timers. Call \`jest.useFakeTimers()\` first.\n${new Error().stack}`,
        );
      }
      if (name === 'getTimerCount') {
        return 0;
      }
      return name.endsWith('Async') ? Promise.resolve() : undefined;
    };
  });
}

function addMissing() {
  bunJest.mocked ??= value => value;
  bunJest.now ??= () => Date.now();
  if (bunJest.replaceProperty) {
    return;
  }
  const restores = new Set<() => void>();
  bunJest.replaceProperty = (...args) => {
    const [target, key, value] = args as [
      Record<string, unknown>,
      string,
      unknown,
    ];
    const original = Object.getOwnPropertyDescriptor(target, key);
    const define = (next: unknown) =>
      Object.defineProperty(target, key, {
        configurable: true,
        enumerable: original?.enumerable ?? true,
        writable: true,
        value: next,
      });
    const restore = () => {
      restores.delete(restore);
      if (original) {
        Object.defineProperty(target, key, original);
      } else {
        Reflect.deleteProperty(target, key);
      }
    };
    restores.add(restore);
    define(value);
    return {replaceValue: define, restore};
  };
  const restoreAllMocks = builtIn('restoreAllMocks');
  bunJest.restoreAllMocks = () => {
    restores.forEach(restore => restore());
    restoreAllMocks();
    return bunJest;
  };
}

/** Jest fails on an empty `.each` table. Bun registers nothing and moves on. */
function refuseEmptyTables() {
  [test, describe].forEach(target => {
    const each = target.each.bind(target) as JestFunction;
    Object.defineProperty(target, 'each', {
      configurable: true,
      value: (table: unknown, ...values: unknown[]) => {
        if (Array.isArray(table) && table.length === 0) {
          throw new Error('`.each` called with an empty Array of table data.');
        }
        return each(table, ...values);
      },
    });
  });
}

function extendJest() {
  addMissing();
  refuseEmptyTables();
  wrapMock('mock');
  wrapMock('doMock');
  wrapUnmock('unmock');
  wrapUnmock('dontMock');
  wrapRegistries();
  wrapTimers();
}

export default extendJest;
