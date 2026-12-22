import path from 'path';
import type {Configuration} from 'webpack';
import type Environment from './types';
import getCommonConfiguration from './webpack.common';

/**
 * One-shot development build, served as static files (`npm run web:static`).
 *
 * For checks that load the page fresh, such as the Playwright suite: no webpack
 * process stays resident between edits, where the dev server holds about 1 GB.
 * Same `__DEV__` build as `npm run web`, without hot reload.
 */
const getConfiguration = (environment: Environment): Configuration => ({
  ...getCommonConfiguration(environment),
  // Source maps are a large share of the build's memory.
  devtool: false,
  // What makes a rebuild take seconds. It lives in the checkout because
  // worktrees share one `node_modules`, so webpack's default place is shared too.
  cache: {
    type: 'filesystem',
    cacheDirectory: path.resolve(__dirname, '../../.webpack-cache'),
    buildDependencies: {
      config: [__filename, path.join(__dirname, '../../babel.config.js')],
      // Patched packages keep their version number, which is all webpack
      // checks in `node_modules`. The trailing slash marks a folder.
      patches: [path.join(__dirname, '../../patches/')],
    },
  },
});

export default getConfiguration;
