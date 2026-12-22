/**
 * First preload of `bun test`: the globals, module resolution and `jest.*`
 * functions that Jest gives the suite through jest.config.js.
 */
import fs from 'fs';
import {createRequire} from 'module';
import path from 'path';
import addPlugin from './bunPlugin';
import importsToRequires from './importsToRequires';
import extendJest from './jestApi';
import {NODE_MODULES, ROOT} from './paths';
import {resolvePlatformFile} from './platformResolver';

// Bun does the same on its own. An explicitly exported TZ wins, as in Jest.
process.env.TZ = process.env.TZ ?? 'utc';

Reflect.set(globalThis, '__DEV__', true);
Reflect.set(globalThis, 'WebSocket', {});
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

// Bun gives these to the repo's own files only. Libraries look for them too:
// @testing-library/react-native registers its cleanup through `afterEach`.
Object.assign(globalThis, {
  jest,
  expect,
  describe,
  test,
  it,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
});
extendJest();

/** Same aliases as babel.config.js. */
const ALIASES = new Map([
  ['@assets', 'assets'],
  ['@auth', 'src/auth'],
  ['@components', 'src/components'],
  ['@context', 'src/context'],
  ['@database', 'src/database'],
  ['@desktop', 'desktop'],
  ['@github', '.github'],
  ['@hooks', 'src/hooks'],
  ['@libs', 'src/libs'],
  ['@navigation', 'src/libs/Navigation'],
  ['@screens', 'src/screens'],
  ['@src', 'src'],
  ['@storage', 'src/storage'],
  ['@styles', 'src/styles'],
  ['@userActions', 'src/libs/actions'],
  ['@utils', 'src/utils'],
]);
const ALIASED = new RegExp(`^(${[...ALIASES.keys()].join('|')})(/|$)`);

const requireFromFirebase = createRequire(
  path.join(NODE_MODULES, 'firebase/package.json'),
);

addPlugin('kiroku-resolution', build => {
  const resolveTo = (base: string) => {
    const file = resolvePlatformFile(base);
    return file ? {path: file} : undefined;
  };

  build.onResolve({filter: ALIASED}, args => {
    const [alias, ...rest] = args.path.split('/');
    return resolveTo(path.join(ROOT, ALIASES.get(alias) ?? '', ...rest));
  });

  build.onResolve({filter: /^\.{1,2}(\/|$)/}, args =>
    !args.importer || args.importer.startsWith(NODE_MODULES)
      ? undefined
      : resolveTo(path.resolve(path.dirname(args.importer), args.path)),
  );

  // Jest resolves every package with the `require` condition. Bun would give
  // `import` and `require` two different Firebase files, and a mock covers one.
  build.onResolve({filter: /^@?firebase\//}, args => ({
    path: requireFromFirebase.resolve(args.path),
  }));

  // `moduleNameMapper` in jest.config.js.
  build.onResolve({filter: /\.lottie$/}, () => ({
    path: path.join(ROOT, '__mocks__/fileMock.ts'),
  }));
  build.onResolve({filter: /^expo\/src\/winter/}, () => ({
    path: path.join(ROOT, '__mocks__/emptyMock.ts'),
  }));

  // The Jest mocks of reanimated and worklets, and the GitHub actions.
  build.onLoad(
    {
      filter:
        /(react-native-reanimated\/src|react-native-worklets\/lib\/module)\/mock(-svg)?\.[jt]s$|\.github\/actions\/javascript\/.*\.ts$/,
    },
    args => ({
      contents: importsToRequires(fs.readFileSync(args.path, 'utf8')),
      loader: args.path.endsWith('.ts') ? 'ts' : 'js',
    }),
  );

  // jest-expo turns every asset into the number 1.
  build.onLoad(
    {
      filter:
        /\.(bmp|gif|jpe?g|png|psd|svg|webp|m4v|mov|mp4|mpe?g|webm|aac|aiff|caf|m4a|mp3|wav|otf|ttf|heic|avif)$/,
    },
    () => ({contents: 'module.exports = 1;', loader: 'js'}),
  );
});
