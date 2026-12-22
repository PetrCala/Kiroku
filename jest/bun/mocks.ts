/**
 * Third preload of `bun test`: the manual mocks in the root `__mocks__` folder.
 * Jest applies those to packages without being asked; Bun only looks there when
 * `jest.mock(name)` is called without a factory.
 */
import fs from 'fs';
import {isBuiltin} from 'module';
import path from 'path';
import {ROOT} from './paths';
import type {Exports} from './types';

const MOCKS = path.join(ROOT, '__mocks__');
const EXTENSION = /\.[jt]sx?$/;

// As in Jest, a file's path is the name of the package it stands in for, and
// Node's own modules are only mocked when a test asks for it.
fs.readdirSync(MOCKS, {encoding: 'utf8', recursive: true})
  .filter(file => EXTENSION.test(file))
  .forEach(file => {
    const name = file.replace(EXTENSION, '');
    if (name === 'react-native' || isBuiltin(name)) {
      return;
    }
    const mockPath = path.join(MOCKS, file);
    if (/^jest\.mock\(/m.test(fs.readFileSync(mockPath, 'utf8'))) {
      // The file registers a factory itself when it is loaded.
      require(mockPath);
    } else {
      jest.mock(name);
    }
  });

/**
 * `__mocks__/react-native.ts` puts its overrides in front of the real module
 * through the prototype chain. Bun reads a mock's own keys only, so every
 * inherited name becomes an own getter that stays lazy.
 */
function flatten(source: Exports): Exports {
  const flat: Exports = {};
  let level: unknown = source;
  while (level && level !== Object.prototype) {
    Object.getOwnPropertyNames(level).forEach(key => {
      if (key in flat || key === '__esModule') {
        return;
      }
      Object.defineProperty(flat, key, {
        configurable: true,
        enumerable: true,
        get: () => source[key],
        set: (value: unknown) => {
          Object.defineProperty(source, key, {
            configurable: true,
            enumerable: true,
            writable: true,
            value,
          });
        },
      });
    });
    level = Object.getPrototypeOf(level);
  }
  return flat;
}

const reactNativeMock = flatten(
  require<Exports>('../../__mocks__/react-native'),
);

jest.mock('react-native', () => reactNativeMock);

/**
 * `screen` is reassigned on every render. Bun copies the exports of a CommonJS
 * package once, at import, so without this a test keeps the empty `screen`.
 */
jest.mock('@testing-library/react-native', () => {
  const actual = jest.requireActual<Exports>('@testing-library/react-native');
  const live: Exports = {};
  Object.keys(actual).forEach(key =>
    Object.defineProperty(live, key, {
      enumerable: true,
      get: () => actual[key],
    }),
  );
  return live;
});

/**
 * The native file lacks `GUTTER_WIDTH`, which its importer names. Under Jest
 * and Metro the name is `undefined`; Bun refuses to link the import.
 */
jest.mock(
  '@styles/utils/generators/TooltipStyleUtils/computeHorizontalShift',
  () => ({
    // eslint-disable-next-line @typescript-eslint/naming-convention
    __esModule: true,
    ...jest.requireActual<Exports>(
      '@styles/utils/generators/TooltipStyleUtils/computeHorizontalShift',
    ),
    GUTTER_WIDTH: undefined,
  }),
);
