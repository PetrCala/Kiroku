#!/usr/bin/env node
/**
 * Prints the fingerprint of the iOS simulator app that the native E2E loop
 * runs against (see e2e/native/README.md).
 *
 * The app is a Debug build: it holds the native code only and loads its JS from
 * Metro. So the fingerprint covers what the native binary is built from, and a
 * branch that only changes JS gets the same fingerprint as master and reuses
 * the app CI already built.
 *
 * CI (.github/workflows/iosSimulatorBuild.yml) names the app artifact after
 * this value and scripts/e2e-native.sh looks the artifact up by it, so it has
 * to come out the same on a runner and on a laptop. It is therefore computed
 * from the committed tree only: no untracked files, no local toolchain
 * versions.
 *
 * Usage:
 *   node scripts/e2e-native-fingerprint.mjs          # fingerprint of HEAD
 *   node scripts/e2e-native-fingerprint.mjs <ref>    # fingerprint of another commit
 *   node scripts/e2e-native-fingerprint.mjs --paths  # the hashed paths, one per line
 */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

// Bump to invalidate every existing app, for example after changing the rules below.
const SCHEMA = 1;

const PATHS = [
  'ios',
  'patches',
  'package-lock.json',
  'Gemfile.lock',
  'firebase.json',
  'app.json',
  'react-native.config.js',
  'assets/fonts/native',
  'e2e/native/build.conf',
];

// Signing material. A simulator build doesn't use it, and renewing a profile shouldn't cost a rebuild.
const IGNORED = /\.gpg$/;

const HASH_LENGTH = 16;

function git(args, encoding = 'utf8') {
  return execFileSync('git', args, {encoding, maxBuffer: 256 * 1024 * 1024});
}

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Every release bumps the version in package-lock.json and in the Info.plist
 * files. Neither changes what the flows exercise, so the version is taken out
 * before hashing. Without this each release would orphan the built app.
 */
function normalize(path, content) {
  if (path === 'package-lock.json') {
    const lock = JSON.parse(content);
    delete lock.version;
    if (lock.packages?.['']) {
      delete lock.packages[''].version;
    }
    return JSON.stringify(lock);
  }
  if (path.startsWith('ios/') && path.endsWith('.plist')) {
    const withoutVersion = content.replace(
      /(<key>CFBundle(?:ShortVersionString|Version)<\/key>\s*<string>)[^<]*(<\/string>)/g,
      '$1$2',
    );
    return withoutVersion === content ? null : withoutVersion;
  }
  return null;
}

const args = process.argv.slice(2);
if (args.includes('--paths')) {
  console.log(PATHS.join('\n'));
  process.exit(0);
}
const ref = args[0] ?? 'HEAD';

const root = git(['rev-parse', '--show-toplevel']).trim();
process.chdir(root);

// "<mode> <type> <object>\t<path>" per entry. Git sorts the tree, so the order is stable.
const entries = git(['ls-tree', '-r', '-z', ref, '--', ...PATHS])
  .split('\0')
  .filter(Boolean);

if (entries.length === 0) {
  console.error(
    `No tracked files found under the fingerprinted paths at ${ref}.`,
  );
  process.exit(1);
}

const hash = createHash('sha256');
hash.update(`schema ${SCHEMA}\n`);
for (const entry of entries) {
  const [meta, path] = entry.split('\t');
  const [mode, type, object] = meta.split(' ');
  if (IGNORED.test(path)) {
    continue;
  }
  let id = object;
  if (
    type === 'blob' &&
    (path === 'package-lock.json' || path.endsWith('.plist'))
  ) {
    const normalized = normalize(path, git(['cat-file', 'blob', object]));
    if (normalized !== null) {
      id = sha256(normalized);
    }
  }
  hash.update(`${mode} ${id} ${path}\n`);
}

console.log(hash.digest('hex').slice(0, HASH_LENGTH));
