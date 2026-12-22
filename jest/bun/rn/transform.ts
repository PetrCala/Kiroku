/**
 * Flow to CommonJS for the React Native family in `node_modules`.
 *
 * Bun's transpiler does not strip Flow, and React Native ships Flow source.
 * Jest gets past this with babel-jest; this file does the same transform once
 * and keeps the result on disk, so a warm run never loads Babel.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {NODE_MODULES, ROOT} from '../paths';

/**
 * Inside `node_modules`, so git ignores it and worktrees that link to one
 * `node_modules` share it. An entry is named after everything that shapes it,
 * so checkouts on different branches can't read each other's stale output.
 */
const CACHE_DIR = path.join(NODE_MODULES, '.cache/bun-rn');

/**
 * Every Flow file in the family carries the pragma; the `type` import forms
 * are a safety net for a file that forgot it.
 */
const FLOW = /@flow\b|^\s*(?:import|export)\s+type(?:of)?\s/m;

/**
 * React Native's own mock files ask for the real module with a path relative
 * to themselves. `reactNativeRequireActual` (a global from `setup.ts`) answers
 * that with the file on disk, whatever a mock or a redirect says.
 */
const REACT_NATIVE_JEST_FILE =
  /[\\/]node_modules[\\/]react-native[\\/]jest[\\/]/;
const REQUIRE_ACTUAL_CALL = /\bjest\.requireActual\(/g;

let fingerprint: Buffer | undefined;

/** Everything besides the file itself that shapes the output. */
function getFingerprint(): Buffer {
  if (!fingerprint) {
    const hash = crypto.createHash('sha1');
    [
      __filename,
      path.join(ROOT, 'babel.config.js'),
      path.join(ROOT, 'bun.lock'),
      // What npm has installed. A worktree that links to another checkout's
      // `node_modules` can have a lockfile that doesn't describe it.
      path.join(NODE_MODULES, '.package-lock.json'),
    ].forEach(file => {
      hash.update(fs.existsSync(file) ? fs.readFileSync(file) : 'missing');
    });
    fingerprint = hash.digest();
  }
  return fingerprint;
}

type Babel = {
  transformSync: (
    source: string,
    options: Record<string, unknown>,
  ) => {code?: string | null} | null;
};

/** The transform Jest does: the `testEnv` block of `babel.config.js`. */
function runBabel(filename: string, source: string): string {
  // Loaded here because a warm run never needs it.
  const babel = require<Babel>('@babel/core');
  const result = babel.transformSync(source, {
    filename,
    cwd: ROOT,
    babelrc: false,
    configFile: path.join(ROOT, 'babel.config.js'),
    browserslistConfigFile: false,
    compact: false,
    retainLines: true,
    sourceMaps: false,
    // `babel.config.js` picks the block by this name.
    caller: {
      name: 'babel-jest',
      supportsStaticESM: false,
      supportsDynamicImport: false,
      supportsTopLevelAwait: false,
      supportsExportNamespaceFrom: false,
    },
  });
  if (typeof result?.code !== 'string') {
    throw new Error(`Babel returned no code for ${filename}`);
  }
  return REACT_NATIVE_JEST_FILE.test(filename)
    ? result.code.replace(
        REQUIRE_ACTUAL_CALL,
        'globalThis.reactNativeRequireActual(__filename, ',
      )
    : result.code;
}

function getCachePath(filename: string, source: string): string {
  const key = crypto
    .createHash('sha1')
    .update(getFingerprint())
    .update(`\0${path.relative(NODE_MODULES, filename)}\0`)
    .update(source)
    .digest('hex');
  return path.join(CACHE_DIR, key.slice(0, 2), `${key}.js`);
}

/**
 * Returns CommonJS for a Flow file, or `undefined` when the file has no Flow
 * in it and Bun can load it as it is.
 */
function transformFlow(filename: string): string | undefined {
  const source = fs.readFileSync(filename, 'utf8');
  if (!FLOW.test(source)) {
    return undefined;
  }

  const cachePath = getCachePath(filename, source);
  try {
    return fs.readFileSync(cachePath, 'utf8');
  } catch {
    // Not cached yet.
  }

  const code = runBabel(filename, source);
  // Write then rename, so a parallel run never reads half a file.
  try {
    fs.mkdirSync(path.dirname(cachePath), {recursive: true});
    const temporary = `${cachePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, code);
    fs.renameSync(temporary, cachePath);
  } catch {
    // A read-only cache folder costs time, not correctness.
  }
  return code;
}

export default transformFlow;
