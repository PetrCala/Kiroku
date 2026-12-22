/**
 * What Jest's `jest-expo` preset sets up before a test file runs, for
 * `bun test`: the globals and module mocks of `react-native/jest/setup.js`,
 * a lazy `react-native` entry, and `jest-expo/src/preset/setup.js`.
 */
import fs from 'fs';
import path from 'path';
import {NODE_MODULES} from '../paths';
import {resolvePlatformFile} from '../platformResolver';
import type {Exports} from '../types';
import {REACT_NATIVE_DIR, redirects} from './plugin';

const REACT_NATIVE_JEST_DIR = path.join(REACT_NATIVE_DIR, 'jest');

function defineGlobal(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    enumerable: true,
    writable: true,
    value,
  });
}

/**
 * The globals block of `react-native/jest/setup.js`. That file can't be loaded
 * itself, because its mocks need another form here (see `setUpModuleMocks`).
 */
function setUpGlobals(): void {
  defineGlobal('IS_REACT_NATIVE_TEST_ENVIRONMENT', true);
  defineGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) =>
    clearTimeout(id),
  );
  defineGlobal('requestAnimationFrame', (callback: (time: number) => void) =>
    setTimeout(() => callback(jest.now()), 0),
  );
  defineGlobal('nativeFabricUIManager', {});
  defineGlobal('performance', {now: jest.fn(Date.now)});
  defineGlobal(
    'regeneratorRuntime',
    require<Exports>('regenerator-runtime/runtime'),
  );

  // Sets `global.ErrorUtils`, which React Native's core expects.
  require('@react-native/js-polyfills/error-guard');
}

function resolvePresetFile(reference: string): string {
  const file = resolvePlatformFile(path.join(REACT_NATIVE_JEST_DIR, reference));
  if (!file) {
    throw new Error(
      `react-native/jest/setup.js names ${reference}, which does not resolve`,
    );
  }
  return file;
}

/**
 * Reads the `mock('m#<module>', 'm#<mock>')` calls out of React Native's own
 * setup file, so the list follows the installed version.
 */
function readPresetMocks(): Array<{target: string; mockFile?: string}> {
  const source = fs
    .readFileSync(path.join(REACT_NATIVE_JEST_DIR, 'setup.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  const call = /\bmock\(\s*'m#([^']+)'\s*(?:,\s*'m#([^']+)'\s*)?,?\s*\)/g;
  const mocks = [...source.matchAll(call)].map(
    ([, target, mockFile]: Array<string | undefined>) => ({
      target: resolvePresetFile(target ?? ''),
      mockFile: mockFile && resolvePresetFile(mockFile),
    }),
  );
  if (mocks.length < 10) {
    throw new Error(
      `Found only ${mocks.length} mocks in react-native/jest/setup.js; its format has probably changed`,
    );
  }
  return mocks;
}

/**
 * `jest.requireActual` for React Native's own mock files (see `transform.ts`):
 * a relative path is resolved from the calling file and loaded by its absolute
 * path, which the redirects leave alone.
 */
function requireActual(fromFile: string, specifier: string): Exports {
  const file = specifier.startsWith('.')
    ? resolvePlatformFile(path.resolve(path.dirname(fromFile), specifier))
    : undefined;
  return file ? require<Exports>(file) : jest.requireActual<Exports>(specifier);
}

/**
 * The `mock(...)` calls of `react-native/jest/setup.js`. A module with a mock
 * file is swapped for that file when it is resolved (see `redirects` in
 * `plugin.ts`), not through `jest.mock`: Bun 1.5.0 hands `require()` only the
 * `default` of a mock marked `__esModule` (oven-sh/bun#48137), and React
 * Native reads `.default` off such a `require()` in many places.
 */
function setUpModuleMocks(): void {
  defineGlobal('reactNativeRequireActual', requireActual);
  readPresetMocks().forEach(({target, mockFile}) => {
    if (mockFile) {
      redirects.set(target, mockFile);
    } else {
      jest.mock(target);
    }
  });
}

/**
 * `react-native/index.js` is CommonJS with about 85 lazy getters. An ES module
 * that imports it straight from disk makes Bun read every getter at once,
 * which loads all of React Native. A mocked module is read through its
 * factory's object each time an export is used, so handing Bun the real
 * exports object this way keeps the getters lazy for every importer.
 */
function setUpLazyEntry(): void {
  // A plain `require` leaves the getters alone; `jest.requireActual` reads
  // them all.
  const reactNative = require<Exports>(path.join(REACT_NATIVE_DIR, 'index.js'));
  jest.mock('react-native', () => reactNative);
}

/** `jest-expo/src/preset/setup.js`, as it is. */
function setUpExpo(): void {
  require(path.join(NODE_MODULES, 'jest-expo/src/preset/setup.js'));
}

function setUp(): void {
  setUpGlobals();
  setUpModuleMocks();
  setUpLazyEntry();
  setUpExpo();
}

export default setUp;
