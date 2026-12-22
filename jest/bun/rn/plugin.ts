/**
 * The Bun plugin behind the React Native runtime: it strips Flow from the
 * family's files as they load, and resolves platform files inside
 * `node_modules` the way Jest does.
 */
import fs from 'fs';
import path from 'path';
import {addPlugin} from '../bunPlugin';
import {NODE_MODULES} from '../paths';
import {isPlatformFile, resolvePlatformFile} from '../platformResolver';
import transformFlow from './transform';

/**
 * The packages Jest runs through Babel (`transformIgnorePatterns` in
 * `jest.config.js`). Flow can only live in these: anything else already loads
 * in Jest without a transform.
 */
const FAMILY_FILE =
  /[\\/]node_modules[\\/](?:react-native|@react-native|@react-navigation|expo-modules-core)[^\\/]*[\\/].*\.jsx?$/;

/**
 * `jest-expo/src/preset/setup.js` mocks one module with a factory that returns
 * `undefined`. Jest accepts that; Bun wants an object.
 */
const JEST_EXPO_SETUP = /[\\/]jest-expo[\\/]src[\\/]preset[\\/]setup\.js$/;
const UNDEFINED_FACTORY = /\(\)\s*=>\s*undefined\s*\)/g;

const REACT_NATIVE_DIR = path.join(NODE_MODULES, 'react-native');

/**
 * Real file to the file that stands in for it. Filled by `setup.ts` from the
 * mock list of `react-native/jest/setup.js`. Only imports written as a
 * relative path or as `react-native/...` are redirected; a file asked for by
 * its absolute path is the file itself, which is how a mock reaches the real
 * module it wraps.
 */
const redirects = new Map<string, string>();

function install(): void {
  addPlugin('react-native-runtime', build => {
    build.onLoad({filter: FAMILY_FILE}, args => {
      const contents = transformFlow(args.path);
      return contents === undefined ? undefined : {contents, loader: 'js'};
    });

    build.onLoad({filter: JEST_EXPO_SETUP}, args => ({
      contents: fs
        .readFileSync(args.path, 'utf8')
        .replace(UNDEFINED_FACTORY, '() => ({}))'),
      loader: 'js',
    }));

    // `./X` from a file in `node_modules`: `X.ios.js` and `X.native.js` come
    // before `X.js`. Everything else is left to Bun, which knows the package's
    // `main`. The app's own files are handled in `../env.ts`.
    build.onResolve({filter: /^\.{1,2}(\/|$)/}, args => {
      if (!args.importer?.startsWith(NODE_MODULES)) {
        return undefined;
      }
      const file = resolvePlatformFile(
        path.resolve(path.dirname(args.importer), args.path),
      );
      if (!file) {
        return undefined;
      }
      const redirect = args.importer.startsWith(REACT_NATIVE_DIR)
        ? redirects.get(file)
        : undefined;
      if (redirect) {
        return {path: redirect};
      }
      return isPlatformFile(file) ? {path: file} : undefined;
    });

    // `react-native/Libraries/...`: resolved on disk, past the package's
    // `exports` map, so platform files are found and deep paths can be mocked.
    build.onResolve({filter: /^react-native\//}, args => {
      const file = resolvePlatformFile(path.join(NODE_MODULES, args.path));
      return file ? {path: redirects.get(file) ?? file} : undefined;
    });
  });
}

export {install, redirects, REACT_NATIVE_DIR};
