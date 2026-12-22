/**
 * Brings Bun's `jest` object in line with Jest 29 where the suite can tell the
 * difference: module mocks, missing functions and fake timer defaults.
 */
import Module, {createRequire} from 'module';
import path from 'path';
import {resolveImport} from './bunPlugin';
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

function wrapMock(name: 'mock' | 'doMock') {
  const mock = builtIn(name);
  const createMockFromModule = builtIn('createMockFromModule');
  const requireMock = builtIn('requireMock');
  bunJest[name] = (...args) => {
    const [specifier, factory, ...options] = args as [string, Factory?];
    let target = specifier;
    if (specifier.startsWith('.')) {
      const absolute = path.resolve(callerDirectory(), specifier);
      target = resolvePlatformFile(absolute) ?? absolute;
    }
    const twin = specifier.startsWith('.')
      ? undefined
      : getRequiredTwin(specifier);
    if (factory) {
      const shared = keepInstance(factory);
      mock(target, shared, ...options);
      if (twin) {
        mock(twin, shared, ...options);
      }
    } else if (specifier.startsWith('@actions/')) {
      // An automock of a package whose files import each other in a circle has
      // to be made before the package counts as mocked.
      const automock = createMockFromModule(specifier);
      mock(target, () => automock);
    } else {
      mock(target);
      if (twin) {
        mock(twin, () => requireMock(specifier));
      }
    }
    return bunJest;
  };
}

function wrapRegistries() {
  const resetModules = builtIn('resetModules');
  const enter = () => {
    currentRegistry = Symbol('isolated registry');
    resetModules();
  };
  const leave = () => {
    currentRegistry = mainRegistry;
    resetModules();
  };
  bunJest.resetModules = () => {
    mainRegistry = Symbol('registry');
    currentRegistry = mainRegistry;
    resetModules();
    return bunJest;
  };
  bunJest.isolateModules = callback => {
    enter();
    try {
      (callback as () => void)();
    } finally {
      leave();
    }
  };
  bunJest.isolateModulesAsync = async callback => {
    enter();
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

function extendJest() {
  addMissing();
  wrapMock('mock');
  wrapMock('doMock');
  wrapRegistries();
  wrapTimers();
}

export default extendJest;
