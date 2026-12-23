import path from 'path';
import type {Configuration} from 'webpack';
import type Environment from './types';
import getCommonConfiguration from './webpack.common';

/**
 * The production web build as a check (`npm run build-web-check`, webBuild.yml).
 * Nothing ships from it.
 *
 * The same configuration as `npm run build-web`, so it fails on the same things,
 * plus a cache on disk that a run on `master` saves and pull requests start from.
 * The deployed site is always built without one (deployWeb.yml): a build on top
 * of a cache joins a few modules in another order, so its files aren't
 * byte-identical to a fresh build's.
 */
const getConfiguration = (environment: Environment): Configuration => ({
  ...getCommonConfiguration(environment),
  cache: {
    type: 'filesystem',
    cacheDirectory: path.resolve(__dirname, '../../.webpack-cache'),
    // A pull request's cache is never saved, so don't spend time writing it.
    readonly: process.env.GITHUB_EVENT_NAME === 'pull_request',
    // As in webpack.static.ts. The key of the CI cache covers the same files.
    buildDependencies: {
      config: [
        path.join(__dirname, '../'),
        path.join(__dirname, '../../babel.config.js'),
      ],
      patches: [path.join(__dirname, '../../patches/')],
    },
  },
});

export default getConfiguration;
