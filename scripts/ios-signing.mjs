#!/usr/bin/env node
/**
 * Kiroku — iOS code-signing renewal (zero-dependency).
 *
 * iOS signing is manual (not fastlane match): GPG-AES256-encrypted assets
 * committed in ios/ and decrypted in CI with the LARGE_SECRET_PASSPHRASE
 * secret. The Apple Distribution certificate and the App Store / Ad-Hoc
 * provisioning profiles expire ~yearly; when they do, every iOS build breaks.
 *
 * This CLI regenerates them through the App Store Connect API (reusing the
 * existing fastlane API key — ios/ios-fastlane-json-key.json{,.gpg} — and the
 * same ES256 JWT minting as scripts/asc.mjs), rebuilds the P12, re-encrypts the
 * committed ios/*.gpg, and opens a PR. The irreversible steps (rotating the
 * IOS_CERTIFICATE_PASSWORD secret + revoking the old cert) are split into a
 * post-merge `finalize` so this is also safe to run proactively before expiry.
 *
 * It NEVER prints the API key, the GPG passphrase, or the new P12 password.
 * Requires Node 18+ (global fetch), OpenSSL 3.x (for the P12), gpg, and — for
 * the P12 verify + finalize — macOS `security` / `gh`. No npm dependencies.
 *
 * Usage:
 *   node scripts/ios-signing.mjs check  [--deep] [--days 21]
 *   node scripts/ios-signing.mjs renew  [--yes] [--p12 <path> --p12-password <pw>] [--profile-suffix .test]
 *   node scripts/ios-signing.mjs finalize [--yes]
 *   node scripts/ios-signing.mjs adhoc-setup [--yes]
 *   node scripts/ios-signing.mjs watch-setup [--yes]
 *   node scripts/ios-signing.mjs liveactivity-setup [--yes]
 *   node scripts/ios-signing.mjs watch-widgets-setup [--yes]
 *
 * Commands:
 *   check    Report expiry + state for the Distribution cert and the Kiroku /
 *            Kiroku_AdHoc (+ the KirokuWatch* watch) profiles via the ASC API.
 *            --deep also decrypts the committed ios/*.gpg and inspects the
 *            embedded certs (the authoritative "will CI build" verdict). Exits
 *            non-zero if expired or within --days. A watch profile that has not
 *            been set up yet (no .gpg) is informational, never a failure.
 *   renew    DRY RUN unless --yes. Mints a new Distribution cert + the CI-critical
 *            profiles (Kiroku, Kiroku_AdHoc, and — once watch-setup has registered
 *            the watch App IDs — KirokuWatch, KirokuWatch_AdHoc), rebuilds
 *            Certificates.p12, re-encrypts the ios/*.gpg, commits on a new branch
 *            and opens a PR. Additive and reversible — never revokes, never
 *            rotates the secret. Watch profiles whose App IDs are not yet
 *            registered are skipped cleanly (run watch-setup first).
 *   finalize DRY RUN unless --yes. POST-MERGE: rotates the IOS_CERTIFICATE_PASSWORD
 *            secret to the new P12 password and revokes the old expired cert /
 *            deletes the old profiles, then clears the scratch state.
 *   app-setup DRY RUN unless --yes. ONE-TIME bundle-id move: ensures the App
 *            Store App ID (--bundle-id) exists with Push + Sign in with Apple + Associated Domains
 *            enabled, then (re)mints ONLY the Kiroku profile bound to it against
 *            the existing valid Distribution cert and re-encrypts
 *            ios/Kiroku.mobileprovision.gpg. Use this when the bundle id changes
 *            but the cert is still valid; `renew` also mints Kiroku but couples
 *            it to rotating the certificate. Does NOT mint a cert, touch the P12
 *            or the other profiles, or git-commit. Idempotent.
 *   adhoc-setup DRY RUN unless --yes. ONE-TIME side-by-side install setup: ensures
 *            the explicit .adhoc App ID exists with Push + Sign in with Apple + Associated Domains
 *            enabled, then (re)mints the Kiroku_AdHoc ad-hoc profile bound to it
 *            (incl. all enabled devices) against the existing valid Distribution
 *            cert and re-encrypts ios/Kiroku_AdHoc.mobileprovision.gpg. Does NOT
 *            mint a cert, touch the P12 / Kiroku profile, or git-commit — review
 *            the .gpg diff and commit it yourself. Idempotent.
 *   watch-setup DRY RUN unless --yes. ONE-TIME watch setup: registers the two
 *            watch App IDs (.watchkitapp + .adhoc.watchkitapp, no capabilities),
 *            mints KirokuWatch (App Store) + KirokuWatch_AdHoc (ad-hoc) against
 *            the existing valid Distribution cert, plus KirokuWatch_Development
 *            best-effort if an Apple Development cert exists, and re-encrypts the
 *            ios/KirokuWatch*.mobileprovision.gpg. Does NOT mint a dist cert,
 *            touch the P12 / phone profiles, or git-commit — review + commit the
 *            .gpg yourself. After this, `renew` covers the two distribution watch
 *            profiles automatically. Idempotent.
 *   liveactivity-setup DRY RUN unless --yes. ONE-TIME Live Activity setup
 *            (Sessions v2 W4): registers the two widget-extension App IDs
 *            (.LiveActivity + .adhoc.LiveActivity, no capabilities), mints
 *            KirokuLiveActivity (App Store) + KirokuLiveActivity_AdHoc (ad-hoc)
 *            against the existing valid Distribution cert, and re-encrypts the
 *            ios/KirokuLiveActivity*.mobileprovision.gpg. No development profile:
 *            local Debug builds of the extension auto-provision. Does NOT mint a
 *            cert, touch the P12 / phone / watch profiles, or git-commit. After
 *            this, `renew` covers both profiles automatically. Idempotent.
 *   watch-widgets-setup DRY RUN unless --yes. ONE-TIME setup for the watch's own
 *            WidgetKit extension (docs/apple-watch-glance.md): registers its two
 *            App IDs (.watchkitapp.widgets + .adhoc.watchkitapp.widgets, no
 *            capabilities), mints KirokuWatchWidgets (App Store) +
 *            KirokuWatchWidgets_AdHoc (ad-hoc) against the existing valid
 *            Distribution cert, and re-encrypts the
 *            ios/KirokuWatchWidgets*.mobileprovision.gpg. Otherwise the same as
 *            liveactivity-setup. Idempotent.
 *
 * Flags:
 *   --yes               actually execute (renew/finalize are dry-run otherwise)
 *   --deep              check: also decrypt + inspect the committed ios/*.gpg
 *   --days <n>          check: warn/fail threshold in days (default 21)
 *   --key <path>        ASC API key JSON (default: ios/ios-fastlane-json-key.json, else the .gpg)
 *   --passphrase <p>    GPG passphrase (default: $LARGE_SECRET_PASSPHRASE)
 *   --p12 <path>        renew: bring-your-own .p12 (skips cert creation; for App-Manager-only keys)
 *   --p12-password <p>  password for --p12 (or, for check --deep, $IOS_CERTIFICATE_PASSWORD)
 *   --cert-type <t>     override the certificateType (default: detected, usually IOS_DISTRIBUTION)
 *   --revoke-cert <id>  renew: revoke this exact distribution cert first to free a cap slot (never automatic)
 *   --bundle-wwdr       renew: bundle the Apple WWDR G6 intermediate into the P12
 *   --profile-suffix <s> renew: append to profile names + write to scratch paths (end-to-end test; does NOT touch ios/*.gpg)
 *   --bundle-id <id>    app bundle id (default: com.kiroku.app)
 *   --adhoc-bundle-id <id> ad-hoc App ID the Kiroku_AdHoc profile binds to (default: <bundle-id>.adhoc)
 *   --watch-bundle-id <id> watch App ID for KirokuWatch / _Development (default: <bundle-id>.watchkitapp)
 *   --watch-adhoc-bundle-id <id> watch ad-hoc App ID for KirokuWatch_AdHoc (default: <adhoc-bundle-id>.watchkitapp)
 *   --live-activity-bundle-id <id> widget App ID for KirokuLiveActivity (default: <bundle-id>.LiveActivity)
 *   --live-activity-adhoc-bundle-id <id> widget ad-hoc App ID for KirokuLiveActivity_AdHoc (default: <adhoc-bundle-id>.LiveActivity)
 *   --watch-widgets-bundle-id <id> App ID for KirokuWatchWidgets (default: <watch-bundle-id>.widgets)
 *   --watch-widgets-adhoc-bundle-id <id> ad-hoc App ID for KirokuWatchWidgets_AdHoc (default: <watch-adhoc-bundle-id>.widgets)
 *   --repo <owner/repo> GitHub repo for the PR + secret (default: PetrCala/Kiroku)
 *   --help, -h          show this help
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_DIR = path.join(ROOT, 'ios');
const BASE = 'https://api.appstoreconnect.apple.com';
const DEFAULT_BUNDLE_ID = 'com.kiroku.app';
// The ad-hoc build ships under a distinct bundle id (".adhoc" suffix) so it
// installs side by side with the App Store build — mirrors Android's
// applicationIdSuffix ".adhoc". The Kiroku_AdHoc profile binds to THIS id.
const DEFAULT_ADHOC_BUNDLE_ID = `${DEFAULT_BUNDLE_ID}.adhoc`;
// The embedded watchOS app's PRODUCT_BUNDLE_IDENTIFIER is the phone id +
// ".watchkitapp" (and the ad-hoc watch id is the .adhoc phone id +
// ".watchkitapp"). The KirokuWatch / KirokuWatch_AdHoc profiles bind to these.
const DEFAULT_WATCH_BUNDLE_ID = `${DEFAULT_BUNDLE_ID}.watchkitapp`;
const DEFAULT_WATCH_ADHOC_BUNDLE_ID = `${DEFAULT_ADHOC_BUNDLE_ID}.watchkitapp`;
// The Live Activity widget extension (Sessions v2 W4). An app extension's
// bundle id must be prefixed by its container's, so the ad-hoc widget hangs off
// the ad-hoc phone id. The KirokuLiveActivity* profiles bind to these.
const DEFAULT_LIVE_ACTIVITY_BUNDLE_ID = `${DEFAULT_BUNDLE_ID}.LiveActivity`;
const DEFAULT_LIVE_ACTIVITY_ADHOC_BUNDLE_ID = `${DEFAULT_ADHOC_BUNDLE_ID}.LiveActivity`;
// The watch's own WidgetKit extension. Its container is the watch app, so both
// ids hang off the watch ids. The KirokuWatchWidgets* profiles bind to these.
const DEFAULT_WATCH_WIDGETS_BUNDLE_ID = `${DEFAULT_WATCH_BUNDLE_ID}.widgets`;
const DEFAULT_WATCH_WIDGETS_ADHOC_BUNDLE_ID = `${DEFAULT_WATCH_ADHOC_BUNDLE_ID}.widgets`;
const STATE_FILE = path.join(IOS_DIR, '.signing-renew-state.json');
const KEY_PLAIN = path.join(IOS_DIR, 'ios-fastlane-json-key.json');
const KEY_GPG = path.join(IOS_DIR, 'ios-fastlane-json-key.json.gpg');
const P12_FILE = 'Certificates.p12';
// Apple WWDR G6 — the current intermediate for 2023+ Apple Distribution leaves.
const WWDR_URL = 'https://www.apple.com/certificateauthority/AppleWWDRCAG6.cer';

const L = (s = '') => console.log(s);

// ---- args -----------------------------------------------------------------
const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
function flag(name, def) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const OPTS = {
  bundleId: flag('bundle-id', process.env.ASC_BUNDLE_ID || DEFAULT_BUNDLE_ID),
  adhocBundleId: flag(
    'adhoc-bundle-id',
    process.env.ASC_ADHOC_BUNDLE_ID || DEFAULT_ADHOC_BUNDLE_ID,
  ),
  watchBundleId: flag(
    'watch-bundle-id',
    process.env.ASC_WATCH_BUNDLE_ID || DEFAULT_WATCH_BUNDLE_ID,
  ),
  watchAdhocBundleId: flag(
    'watch-adhoc-bundle-id',
    process.env.ASC_WATCH_ADHOC_BUNDLE_ID || DEFAULT_WATCH_ADHOC_BUNDLE_ID,
  ),
  liveActivityBundleId: flag(
    'live-activity-bundle-id',
    process.env.ASC_LIVE_ACTIVITY_BUNDLE_ID || DEFAULT_LIVE_ACTIVITY_BUNDLE_ID,
  ),
  liveActivityAdhocBundleId: flag(
    'live-activity-adhoc-bundle-id',
    process.env.ASC_LIVE_ACTIVITY_ADHOC_BUNDLE_ID ||
      DEFAULT_LIVE_ACTIVITY_ADHOC_BUNDLE_ID,
  ),
  watchWidgetsBundleId: flag(
    'watch-widgets-bundle-id',
    process.env.ASC_WATCH_WIDGETS_BUNDLE_ID || DEFAULT_WATCH_WIDGETS_BUNDLE_ID,
  ),
  watchWidgetsAdhocBundleId: flag(
    'watch-widgets-adhoc-bundle-id',
    process.env.ASC_WATCH_WIDGETS_ADHOC_BUNDLE_ID ||
      DEFAULT_WATCH_WIDGETS_ADHOC_BUNDLE_ID,
  ),
  keyPath: flag('key', process.env.ASC_KEY_JSON),
  passphrase: flag('passphrase', process.env.LARGE_SECRET_PASSPHRASE),
  days: Number(flag('days', 21)),
  certType: flag('cert-type'),
  revokeCert: flag('revoke-cert'),
  p12: flag('p12'),
  p12Password: flag('p12-password', process.env.IOS_CERTIFICATE_PASSWORD),
  profileSuffix: flag('profile-suffix', ''),
  repo: flag('repo', 'PetrCala/Kiroku'),
  deep: argv.includes('--deep'),
  bundleWwdr: argv.includes('--bundle-wwdr'),
  yes: argv.includes('--yes'),
  help: argv.includes('--help') || argv.includes('-h'),
};

// The CI-critical profile set. Kiroku (platformDeploy.yml `beta`) and
// Kiroku_AdHoc (testBuild.yml `build_internal`) are bound BY NAME in the
// Fastfile export_options, so regenerated profiles MUST keep these names. All
// of these are distribution-signed, so one new cert covers them.
//
// The two KirokuWatch* profiles sign the EMBEDDED Apple Watch app (same lanes,
// same Apple Distribution cert). They are `optional`: `renew`/`check` skip them
// cleanly until their App IDs are registered by the one-time `watch-setup`, so a
// plain renew never breaks on a not-yet-set-up watch. Once set up, every yearly
// `renew` keeps them fresh alongside the phone profiles. The development-only
// KirokuWatch_Development profile is NOT here (it needs a separate Apple
// Development cert); `watch-setup` mints it best-effort.
//
// The two KirokuLiveActivity* profiles sign the embedded WidgetKit extension
// that renders the Live Activity, on the same lanes and the same cert. Same
// `optional` treatment, registered by the one-time `liveactivity-setup`. There
// is no development counterpart: the extension's Debug configurations sign
// automatically, so only CI needs a committed profile.
//
// The two KirokuWatchWidgets* profiles sign the watch's own WidgetKit extension,
// embedded in the watch app. Exactly the same treatment, registered by the
// one-time `watch-widgets-setup`.
//
// `bundle` returns the App ID each profile binds to. Kiroku → the App Store
// bundle id; *_AdHoc → the distinct ".adhoc" id (side-by-side install); the
// watch ids append ".watchkitapp". Resolving per-profile (not one global bundle
// id) is what keeps every yearly `renew` coexistence- and watch-aware.
const PROFILES = [
  {
    name: 'Kiroku',
    file: 'Kiroku.mobileprovision',
    type: 'IOS_APP_STORE',
    devices: false,
    bundle: () => OPTS.bundleId,
  },
  {
    name: 'Kiroku_AdHoc',
    file: 'Kiroku_AdHoc.mobileprovision',
    type: 'IOS_APP_ADHOC',
    devices: true,
    bundle: () => OPTS.adhocBundleId,
  },
  {
    name: 'KirokuWatch',
    file: 'KirokuWatch.mobileprovision',
    type: 'IOS_APP_STORE',
    devices: false,
    bundle: () => OPTS.watchBundleId,
    optional: true,
    setupCmd: 'watch-setup',
  },
  {
    name: 'KirokuWatch_AdHoc',
    file: 'KirokuWatch_AdHoc.mobileprovision',
    type: 'IOS_APP_ADHOC',
    devices: true,
    bundle: () => OPTS.watchAdhocBundleId,
    optional: true,
    setupCmd: 'watch-setup',
  },
  {
    name: 'KirokuLiveActivity',
    file: 'KirokuLiveActivity.mobileprovision',
    type: 'IOS_APP_STORE',
    devices: false,
    bundle: () => OPTS.liveActivityBundleId,
    optional: true,
    setupCmd: 'liveactivity-setup',
  },
  {
    name: 'KirokuLiveActivity_AdHoc',
    file: 'KirokuLiveActivity_AdHoc.mobileprovision',
    type: 'IOS_APP_ADHOC',
    devices: true,
    bundle: () => OPTS.liveActivityAdhocBundleId,
    optional: true,
    setupCmd: 'liveactivity-setup',
  },
  {
    name: 'KirokuWatchWidgets',
    file: 'KirokuWatchWidgets.mobileprovision',
    type: 'IOS_APP_STORE',
    devices: false,
    bundle: () => OPTS.watchWidgetsBundleId,
    optional: true,
    setupCmd: 'watch-widgets-setup',
  },
  {
    name: 'KirokuWatchWidgets_AdHoc',
    file: 'KirokuWatchWidgets_AdHoc.mobileprovision',
    type: 'IOS_APP_ADHOC',
    devices: true,
    bundle: () => OPTS.watchWidgetsAdhocBundleId,
    optional: true,
    setupCmd: 'watch-widgets-setup',
  },
];
// The watch development profile is minted by `watch-setup` (best-effort, needs
// an Apple Development cert) and is not part of the distribution `renew` set.
const WATCH_DEV_PROFILE = {
  name: 'KirokuWatch_Development',
  file: 'KirokuWatch_Development.mobileprovision',
  type: 'IOS_APP_DEVELOPMENT',
  bundle: () => OPTS.watchBundleId,
};

function usage() {
  L(
    fs
      .readFileSync(fileURLToPath(import.meta.url), 'utf8')
      .split('\n')
      .filter(l => l.startsWith(' *'))
      .map(l => l.slice(3))
      .join('\n'),
  );
}

// ---- auth (ES256 JWT, no deps) -------------------------------------------
// Kept intentionally in sync with scripts/asc.mjs — duplicated rather than
// shared so the release-critical asc.mjs is never coupled to this tool.
const b64url = input =>
  Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
function mintToken(k) {
  const header = b64url(
    JSON.stringify({alg: 'ES256', kid: k.key_id, typ: 'JWT'}),
  );
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(
    JSON.stringify({
      iss: k.issuer_id,
      iat: now,
      exp: now + 1200,
      aud: 'appstoreconnect-v1',
    }),
  );
  const signer = crypto.createSign('SHA256');
  signer.update(`${header}.${payload}`);
  const sig = signer.sign({key: k.key, dsaEncoding: 'ieee-p1363'});
  return `${header}.${payload}.${b64url(sig)}`;
}

let TOKEN;
async function api(method, p, body) {
  const url = p.startsWith('http') ? p : BASE + p;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {raw: text};
  }
  if (!res.ok) {
    const err = new Error(
      `HTTP ${res.status} ${method} ${url}\n${JSON.stringify(parsed, null, 2)}`,
    );
    err.status = res.status;
    err.body = parsed;
    throw err;
  }
  return parsed;
}
// Follow `links.next` so we never silently cap a list at one page.
async function apiList(p) {
  let out = [];
  let next = p;
  while (next) {
    const r = await api('GET', next);
    out = out.concat(r.data || []);
    next = r.links && r.links.next ? r.links.next : null;
  }
  return out;
}

// ---- shell helpers --------------------------------------------------------
function run(bin, args, opts = {}) {
  const encoding = opts.encoding ?? 'utf8';
  let {input} = opts;
  // With a string `input` and encoding:'buffer', execFileSync would try
  // Buffer.from(input, 'buffer') → "Unknown encoding: buffer". Hand it a Buffer.
  if (encoding === 'buffer' && typeof input === 'string')
    input = Buffer.from(input);
  return execFileSync(bin, args, {
    encoding,
    input,
    env: opts.env ? {...process.env, ...opts.env} : process.env,
    stdio: opts.stdio ?? ['pipe', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
}
// Resolve an OpenSSL 3.x binary. The P12 must be written in the legacy
// PKCS#12 format (RC2/3DES + SHA-1 MAC) — empirically the only format macOS
// `security import` (the call fastlane runs in CI) accepts; modern
// PBES2/AES-256 P12s are rejected. OpenSSL 3's `-legacy` flag produces it
// (LibreSSL doesn't accept the flag), so the P12 step requires OpenSSL 3.x.
// This is safe: the P12 is GPG-AES256-encrypted at rest and is only a transient
// CI build artifact.
function resolveOpenssl3() {
  const candidates = [
    process.env.OPENSSL3_BIN,
    '/opt/homebrew/opt/openssl@3/bin/openssl',
    '/usr/local/opt/openssl@3/bin/openssl',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      if (run(c, ['version']).startsWith('OpenSSL 3')) return c;
    } catch {
      /* try next */
    }
  }
  try {
    if (run('openssl', ['version']).startsWith('OpenSSL 3')) return 'openssl';
  } catch {
    /* fall through */
  }
  return null;
}
const OPENSSL3 = resolveOpenssl3();
function requireOpenssl3() {
  if (!OPENSSL3)
    throw new Error(
      'OpenSSL 3.x is required for the P12 step (LibreSSL on PATH is not supported). Install with: brew install openssl@3',
    );
  return OPENSSL3;
}
const openssl = (args, opts) => run(OPENSSL3 || 'openssl', args, opts);

let tmpRoot;
function tmpDir() {
  if (!tmpRoot)
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kiroku-signing-'));
  return tmpRoot;
}
function tmpFile(name) {
  return path.join(tmpDir(), name);
}
function cleanupTmp() {
  if (tmpRoot) fs.rmSync(tmpRoot, {recursive: true, force: true});
}

// ---- gpg ------------------------------------------------------------------
function requirePassphrase(reason) {
  if (!OPTS.passphrase)
    throw new Error(
      `Need the GPG passphrase to ${reason}. Set LARGE_SECRET_PASSPHRASE or pass --passphrase.`,
    );
}
function gpgDecrypt(gpgPath) {
  requirePassphrase(`decrypt ${path.basename(gpgPath)}`);
  return run(
    'gpg',
    [
      '--quiet',
      '--batch',
      '--yes',
      '--pinentry-mode',
      'loopback',
      '--passphrase-fd',
      '0',
      '--decrypt',
      gpgPath,
    ],
    {
      input: OPTS.passphrase,
      encoding: 'buffer',
    },
  );
}
// Mirrors scripts/encrypt.sh (AES256 symmetric) so CI's gpg --decrypt works
// unchanged; overwrites the .gpg (encrypt.sh refuses to). Passphrase via fd 0
// to keep it out of argv/ps.
function gpgEncryptOverwrite(plainPath) {
  requirePassphrase(`encrypt ${path.basename(plainPath)}`);
  run(
    'gpg',
    [
      '--batch',
      '--yes',
      '--pinentry-mode',
      'loopback',
      '--passphrase-fd',
      '0',
      '--symmetric',
      '--cipher-algo',
      'AES256',
      '--output',
      `${plainPath}.gpg`,
      plainPath,
    ],
    {
      input: OPTS.passphrase,
    },
  );
}

// ---- scratch state --------------------------------------------------------
// Module-level so the renew helpers mutate one shared object (avoids threading
// + reassigning a `state` parameter through every step).
let STATE = {};
function loadState() {
  try {
    STATE = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    STATE = {};
  }
  return STATE;
}
function saveState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify(STATE, null, 2), {mode: 0o600});
}
function clearState() {
  STATE = {};
  fs.rmSync(STATE_FILE, {force: true});
}

// ---- key loading ----------------------------------------------------------
function loadKey() {
  let raw;
  if (OPTS.keyPath && fs.existsSync(OPTS.keyPath))
    raw = fs.readFileSync(OPTS.keyPath, 'utf8');
  else if (fs.existsSync(KEY_PLAIN)) raw = fs.readFileSync(KEY_PLAIN, 'utf8');
  else if (fs.existsSync(KEY_GPG)) raw = gpgDecrypt(KEY_GPG).toString('utf8');
  else
    throw new Error(
      'No ASC API key found (--key, ios/ios-fastlane-json-key.json, or its .gpg).',
    );
  const k = JSON.parse(raw);
  if (!k.key_id || !k.issuer_id || !k.key)
    throw new Error('ASC key JSON missing key_id/issuer_id/key.');
  return k;
}

// ---- ASC resources --------------------------------------------------------
const isDistribution = c =>
  /DISTRIBUTION/.test(c.attributes.certificateType || '');
async function listDistributionCerts() {
  return (await apiList('/v1/certificates?limit=200')).filter(isDistribution);
}
const isDevelopment = c =>
  /DEVELOPMENT/.test(c.attributes.certificateType || '');
async function listDevelopmentCerts() {
  return (await apiList('/v1/certificates?limit=200')).filter(isDevelopment);
}
async function listManagedProfiles() {
  const all = await apiList('/v1/profiles?limit=200');
  const wanted = PROFILES.map(p => p.name + OPTS.profileSuffix);
  return all.filter(p => wanted.includes(p.attributes.name));
}
async function findBundleResource(bundleId) {
  const ids = await apiList(
    `/v1/bundleIds?filter[identifier]=${encodeURIComponent(bundleId)}&limit=200`,
  );
  return ids.find(b => b.attributes.identifier === bundleId) || null;
}
async function resolveBundleResourceId(bundleId = OPTS.bundleId) {
  const exact = await findBundleResource(bundleId);
  if (!exact)
    throw new Error(
      `No bundleId resource matching ${bundleId}. Register it first (adhoc-setup creates the .adhoc App ID automatically).`,
    );
  return exact.id;
}
// Cache so a single run resolves each App ID once across all profiles.
const bundleResCache = new Map();
async function resolveBundleResIdCached(bundleId) {
  if (!bundleResCache.has(bundleId))
    bundleResCache.set(bundleId, await resolveBundleResourceId(bundleId));
  return bundleResCache.get(bundleId);
}

// Create the explicit App ID if it doesn't exist yet. iOS bundle ids carry a
// human name (no spaces/special chars in the API); we derive a readable one.
async function ensureBundleId(bundleId, name) {
  const existing = await findBundleResource(bundleId);
  if (existing) {
    L(`App ID ${bundleId} already registered (${existing.id}).`);
    return existing.id;
  }
  if (!OPTS.yes) {
    L(`Would CREATE App ID ${bundleId} (name "${name}", platform IOS).`);
    return null;
  }
  let res;
  try {
    res = await api('POST', '/v1/bundleIds', {
      data: {
        type: 'bundleIds',
        attributes: {identifier: bundleId, name, platform: 'IOS'},
      },
    });
  } catch (e) {
    if (e.status === 403)
      throw new Error(
        'ASC API key lacks Admin rights — App ID creation requires the Admin role.\n' +
          `Create the App ID ${bundleId} manually in the portal (Identifiers → +), enable Push Notifications + Sign in with Apple + Associated Domains, then re-run adhoc-setup (it will find it and mint the profile).`,
      );
    throw e;
  }
  bundleResCache.set(bundleId, res.data.id);
  L(`Created App ID ${bundleId} (${res.data.id}).`);
  return res.data.id;
}

// Enable capabilities on an App ID, idempotently. Each descriptor is
// {type, settings?}: Push is a bare enable; Sign in with Apple REQUIRES a
// configuration ("primary App ID"), or the API rejects it with a 409
// "select at least one configuration".
async function ensureBundleCapabilities(bundleResId, capabilities) {
  const existing = await apiList(
    `/v1/bundleIds/${bundleResId}/bundleIdCapabilities?limit=200`,
  ).catch(() => []);
  const have = new Set(existing.map(c => c.attributes.capabilityType));
  for (const cap of capabilities) {
    if (have.has(cap.type)) {
      L(`  capability ${cap.type}: already enabled.`);
      continue;
    }
    if (!OPTS.yes) {
      L(`  capability ${cap.type}: would enable.`);
      continue;
    }
    await api('POST', '/v1/bundleIdCapabilities', {
      data: {
        type: 'bundleIdCapabilities',
        attributes: {
          capabilityType: cap.type,
          ...(cap.settings ? {settings: cap.settings} : {}),
        },
        relationships: {
          bundleId: {data: {type: 'bundleIds', id: bundleResId}},
        },
      },
    });
    L(`  capability ${cap.type}: enabled ✓`);
  }
}
async function listEnabledDeviceIds() {
  return (await apiList('/v1/devices?filter[status]=ENABLED&limit=200')).map(
    d => d.id,
  );
}

// ---- cert / profile inspection (no Apple call) ---------------------------
const daysUntil = d =>
  Math.floor((new Date(d).getTime() - Date.now()) / 86400000);
function x509(input) {
  const c = new crypto.X509Certificate(input);
  return {notAfter: c.validTo, serial: c.serialNumber, subject: c.subject};
}
// Decode a .mobileprovision (CMS) → its embedded plist via macOS security, then
// pull fields with `plutil -extract` (not `-convert json`, which rejects the
// plist's <date>/<data> nodes).
function readProfile(mpPath) {
  const xml = run('security', ['cms', '-D', '-i', mpPath]);
  const pl = tmpFile('profile.plist');
  fs.writeFileSync(pl, xml);
  const extract = key => {
    try {
      return run('plutil', ['-extract', key, 'raw', '-o', '-', pl]).trim();
    } catch {
      return null;
    }
  };
  const certs = [];
  for (let i = 0; ; i++) {
    const b64 = extract(`DeveloperCertificates.${i}`);
    if (!b64) break;
    certs.push(x509(Buffer.from(b64, 'base64')));
  }
  return {
    name: extract('Name'),
    uuid: extract('UUID'),
    expirationDate: extract('ExpirationDate'),
    certs,
  };
}

// ===========================================================================
// check
// ===========================================================================
async function cmdCheck() {
  let bad = false;
  const classify = date => {
    const d = daysUntil(date);
    if (d < 0) return {tag: '✗ EXPIRED', expiring: true};
    if (d <= OPTS.days) return {tag: `⚠ ${d}d`, expiring: true};
    return {tag: `✓ ${d}d`, expiring: false};
  };
  const flagDays = (label, date, extra) => {
    const {tag, expiring} = classify(date);
    if (expiring) bad = true;
    L(
      `  ${label}: ${tag} (until ${new Date(date).toISOString().slice(0, 10)}${extra ? `, ${extra}` : ''})`,
    );
  };

  L('PORTAL (App Store Connect API):');
  const certs = await listDistributionCerts();
  if (!certs.length) {
    L('  Distribution cert: ✗ NONE on the account');
    bad = true;
  } else {
    certs.forEach(c =>
      flagDays(
        `Distribution cert ${c.attributes.certificateType} ${c.id}`,
        c.attributes.expirationDate,
      ),
    );
  }
  const profiles = await listManagedProfiles();
  for (const want of PROFILES) {
    const name = want.name + OPTS.profileSuffix;
    const p = profiles.find(x => x.attributes.name === name);
    // An optional profile (watch, widgets) only counts once its .gpg is
    // committed (i.e. adopted into CI). Until then it's purely informational:
    // `check` must not cry wolf before its one-time setup runs, even if a stale
    // portal profile lingers.
    const adopted =
      !want.optional || fs.existsSync(path.join(IOS_DIR, `${want.file}.gpg`));
    if (!adopted) {
      if (!p) {
        L(`  Profile ${name}: - not set up (run ${want.setupCmd})`);
      } else {
        const d = daysUntil(p.attributes.expirationDate);
        L(
          `  Profile ${name}: - not set up (portal has a ${d < 0 ? 'stale expired' : 'pre-existing'} profile; ${want.setupCmd} will replace it)`,
        );
      }
      continue;
    }
    if (!p) {
      L(`  Profile ${name}: ✗ NONE`);
      bad = true;
    } else {
      flagDays(
        `Profile ${name}`,
        p.attributes.expirationDate,
        p.attributes.profileState,
      );
    }
  }

  // --deep (or auto when the passphrase is available): the committed .gpg is
  // what CI actually consumes; the portal can be green while a stale asset
  // still breaks the build.
  if (OPTS.deep || OPTS.passphrase) {
    L('\nCOMMITTED ASSETS (decrypted ios/*.gpg — what CI builds with):');
    for (const want of PROFILES) {
      const gpg = path.join(IOS_DIR, `${want.file}.gpg`);
      if (!fs.existsSync(gpg)) {
        L(`  ${want.file}: (no .gpg committed)`);
        continue;
      }
      const mp = tmpFile(want.file);
      fs.writeFileSync(mp, gpgDecrypt(gpg));
      const info = readProfile(mp);
      flagDays(`${want.file} [${info.name}]`, info.expirationDate);
      info.certs.forEach((c, i) =>
        flagDays(
          `  └ embedded cert ${i} (${c.subject.split('\n')[0]})`,
          c.notAfter,
        ),
      );
      fs.rmSync(mp, {force: true});
    }
    L('  (the embedded cert expiry above is the true CI signing constraint)');
  } else {
    L(
      '\n(run with --deep, or set LARGE_SECRET_PASSPHRASE, to inspect the committed ios/*.gpg)',
    );
  }

  L(
    bad
      ? '\nRESULT: action needed — something is expired or within the threshold.'
      : '\nRESULT: all green ✓',
  );
  process.exitCode = bad ? 1 : 0;
}

// ===========================================================================
// renew
// ===========================================================================
function ensureGitReady() {
  // Only require a clean tree. Running from master is fine — renew always cuts
  // its own automation/* branch (below) and never commits to or pushes master.
  const dirty = run('git', ['-C', ROOT, 'status', '--porcelain']).trim();
  if (dirty)
    throw new Error(
      `Working tree is not clean — commit/stash first:\n${dirty}`,
    );
}

async function ensureCertificate(bundleHint) {
  // Resume: reuse an in-flight cert from a previous interrupted run.
  if (STATE.newCert && STATE.privateKeyPem && STATE.certPem) {
    const still = await api(
      'GET',
      `/v1/certificates/${STATE.newCert.id}`,
    ).catch(() => null);
    if (still) {
      L(
        `Resuming with in-flight cert ${STATE.newCert.id} from a previous run.`,
      );
      return;
    }
  }
  // BYO-cert: an externally created P12 (covers an App-Manager-only API key).
  if (OPTS.p12) {
    if (!OPTS.p12Password) throw new Error('--p12 requires --p12-password.');
    STATE.byoP12 = {path: path.resolve(OPTS.p12), password: OPTS.p12Password};
    saveState();
    return;
  }

  // Free a cap slot by revoking the exact cert the operator named. Guarded:
  // only ever revokes that one id (validated as a current distribution cert),
  // never picks a valid cert to revoke on its own.
  if (OPTS.revokeCert && !STATE.revokedForSlot) {
    const target = (await listDistributionCerts()).find(
      c => c.id === OPTS.revokeCert,
    );
    if (!target)
      throw new Error(
        `--revoke-cert ${OPTS.revokeCert} is not a current distribution certificate.`,
      );
    await api('DELETE', `/v1/certificates/${OPTS.revokeCert}`);
    STATE.revokedForSlot = OPTS.revokeCert;
    saveState();
    L(`Revoked cert ${OPTS.revokeCert} to free a cap slot.`);
  }

  const certType = OPTS.certType || STATE.certType;
  const keyPath = tmpFile('signing.key');
  const csrPath = tmpFile('signing.csr');
  openssl([
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    csrPath,
    '-subj',
    `/CN=Kiroku ${certType}/O=${bundleHint}`,
  ]);
  STATE.privateKeyPem = fs.readFileSync(keyPath, 'utf8');
  saveState(); // persist the key BEFORE the cert exists, so a retry can resume
  const csrContent = fs.readFileSync(csrPath, 'utf8');

  let created;
  try {
    created = await api('POST', '/v1/certificates', {
      data: {
        type: 'certificates',
        attributes: {certificateType: certType, csrContent},
      },
    });
  } catch (e) {
    if (e.status === 403)
      throw new Error(
        'ASC API key lacks Admin rights — certificate creation requires the Admin role.\nElevate the key in ASC → Users and Access → Integrations, or use the --p12 bring-your-own-cert path.',
      );
    if (
      e.status === 409 ||
      /maximum number of certificates/i.test(JSON.stringify(e.body || ''))
    ) {
      const expired = (await listDistributionCerts()).filter(
        c => daysUntil(c.attributes.expirationDate) < 0,
      );
      if (!expired.length)
        throw new Error(
          'At the certificate cap and no expired certificate to free a slot. Revoke a cert manually (never auto-revoke a valid one), then re-run.',
        );
      L(
        `At the cert cap — revoking the EXPIRED cert ${expired[0].id} to free a slot.`,
      );
      await api('DELETE', `/v1/certificates/${expired[0].id}`);
      created = await api('POST', '/v1/certificates', {
        data: {
          type: 'certificates',
          attributes: {certificateType: certType, csrContent},
        },
      });
    } else throw e;
  }
  STATE.newCert = {
    id: created.data.id,
    type: created.data.attributes.certificateType,
    serial: created.data.attributes.serialNumber,
    expirationDate: created.data.attributes.expirationDate,
  };
  STATE.certPem = run(OPENSSL3 || 'openssl', ['x509', '-inform', 'DER'], {
    input: Buffer.from(created.data.attributes.certificateContent, 'base64'),
  });
  saveState();
  L(
    `Created cert ${STATE.newCert.id} (${STATE.newCert.type}), expires ${STATE.newCert.expirationDate}.`,
  );
}

function buildAndVerifyP12() {
  if (STATE.byoP12) return STATE.byoP12; // already a usable P12
  requireOpenssl3();
  const keyPath = tmpFile('signing.key');
  const certPath = tmpFile('cert.pem');
  const p12Path = tmpFile(P12_FILE);
  fs.writeFileSync(keyPath, STATE.privateKeyPem);
  fs.writeFileSync(certPath, STATE.certPem);
  const password =
    STATE.p12Password || crypto.randomBytes(24).toString('base64url');
  STATE.p12Password = password;
  saveState();

  // `-legacy` → RC2/3DES + SHA-1 MAC, the only PKCS#12 format macOS `security
  // import` accepts. See resolveOpenssl3() for why this is safe.
  const args = [
    'pkcs12',
    '-export',
    '-legacy',
    '-inkey',
    keyPath,
    '-in',
    certPath,
    '-name',
    `Apple Distribution: Kiroku (${STATE.newCert?.type || 'cert'})`,
    '-passout',
    'env:P12PW',
    '-out',
    p12Path,
  ];
  if (OPTS.bundleWwdr) {
    const wwdr = tmpFile('wwdr.cer');
    run('curl', ['-fsSL', '-o', wwdr, WWDR_URL]);
    const wwdrPem = tmpFile('wwdr.pem');
    fs.writeFileSync(wwdrPem, openssl(['x509', '-inform', 'DER', '-in', wwdr]));
    args.splice(args.indexOf('-name'), 0, '-certfile', wwdrPem);
  }
  openssl(args, {env: {P12PW: password}});

  // Verify with the SAME `security import` fastlane runs in CI, in a throwaway keychain.
  const kc = tmpFile('verify.keychain-db');
  const kcPw = crypto.randomBytes(12).toString('hex');
  run('security', ['create-keychain', '-p', kcPw, kc]);
  try {
    run('security', [
      'import',
      p12Path,
      '-k',
      kc,
      '-P',
      password,
      '-T',
      '/usr/bin/codesign',
    ]);
    L('P12 verified via `security import` ✓');
  } finally {
    run('security', ['delete-keychain', kc]);
  }
  return {path: p12Path, password};
}

async function ensureProfiles(ctx) {
  STATE.profiles = STATE.profiles || {};
  STATE.oldProfiles = STATE.oldProfiles || {};
  const existing = await listManagedProfiles();
  for (const want of PROFILES) {
    if (ctx.only && !ctx.only.has(want.name)) continue;
    const fullName = want.name + OPTS.profileSuffix;
    if (STATE.profiles[fullName]) {
      L(
        `Profile ${fullName} already created this run (${STATE.profiles[fullName].id}).`,
      );
      continue;
    }
    // Optional profiles (the watch set) are only minted once their App ID is
    // registered (one-time `watch-setup`). Skip cleanly otherwise so a plain
    // `renew` never fails on a watch that hasn't been set up yet.
    if (want.optional && !bundleResCache.has(want.bundle())) {
      const res = await findBundleResource(want.bundle());
      if (!res) {
        L(
          `  ${fullName}: App ID ${want.bundle()} not registered, skipping (run \`${want.setupCmd}\`).`,
        );
        continue;
      }
      bundleResCache.set(want.bundle(), res.id);
    }
    const old = existing.find(p => p.attributes.name === fullName);
    if (old) {
      STATE.oldProfiles[fullName] = old.id; // retained for finalize
      saveState();
    }
    const bundleResId = await resolveBundleResIdCached(want.bundle());
    const relationships = {
      bundleId: {data: {type: 'bundleIds', id: bundleResId}},
      certificates: {data: [{type: 'certificates', id: ctx.certId}]},
    };
    if (want.devices)
      relationships.devices = {
        data: ctx.deviceIds.map(id => ({type: 'devices', id})),
      };
    let res;
    try {
      res = await api('POST', '/v1/profiles', {
        data: {
          type: 'profiles',
          attributes: {name: fullName, profileType: want.type},
          relationships,
        },
      });
    } catch (e) {
      // Name collision with the (expired) old profile → delete it and retry.
      if (
        old &&
        (e.status === 409 ||
          /name.*taken|already exists/i.test(JSON.stringify(e.body || '')))
      ) {
        await api('DELETE', `/v1/profiles/${old.id}`);
        delete STATE.oldProfiles[fullName];
        res = await api('POST', '/v1/profiles', {
          data: {
            type: 'profiles',
            attributes: {name: fullName, profileType: want.type},
            relationships,
          },
        });
      } else throw e;
    }
    const outPath = OPTS.profileSuffix
      ? tmpFile(want.file)
      : path.join(IOS_DIR, want.file);
    fs.writeFileSync(
      outPath,
      Buffer.from(res.data.attributes.profileContent, 'base64'),
    );
    STATE.profiles[fullName] = {id: res.data.id, file: outPath};
    saveState();
    L(
      `Created profile ${fullName} (${res.data.id}) → ${path.relative(ROOT, outPath)}`,
    );
  }
}

async function cmdRenew() {
  if (!OPTS.yes)
    L('DRY RUN — no changes will be made (pass --yes to execute).\n');
  else L('EXECUTING renew (--yes).\n');

  // Step 0 — read current state of the world. Each profile resolves its own
  // App ID (Kiroku → app bundle, Kiroku_AdHoc → .adhoc) inside ensureProfiles.
  const deviceIds = await listEnabledDeviceIds();
  const certs = await listDistributionCerts();
  // Default to Apple Distribution (DISTRIBUTION) — the modern type Xcode expects
  // (the project pins CODE_SIGN_IDENTITY = "Apple Distribution: …"). Don't copy
  // whatever legacy iOS-Distribution cert happens to linger on the account.
  // Override with --cert-type.
  const certType = OPTS.certType || 'DISTRIBUTION';
  const existingProfiles = await listManagedProfiles();

  L('Plan:');
  L(`  enabled devices:   ${deviceIds.length}`);
  L(
    `  cert type:         ${certType}${OPTS.certType ? ' (forced)' : ' (default Apple Distribution)'}`,
  );
  L(
    `  existing dist certs: ${certs.map(c => `${c.id}[${daysUntil(c.attributes.expirationDate)}d]`).join(', ') || 'none'}`,
  );
  if (OPTS.revokeCert)
    L(`  revoke first:      ${OPTS.revokeCert} (to free a cap slot)`);
  if (OPTS.p12) L(`  cert source:       BYO --p12 ${OPTS.p12}`);
  else L('  cert source:       mint a new Apple Distribution cert via ASC API');
  const plannedFiles = [];
  for (const want of PROFILES) {
    const fullName = want.name + OPTS.profileSuffix;
    // Optional (watch) profiles only mint once their App ID is registered.
    if (want.optional && !(await findBundleResource(want.bundle()))) {
      L(
        `  profile ${fullName} (${want.type}, bundle ${want.bundle()}): SKIP: App ID not registered (run \`${want.setupCmd}\`)`,
      );
      continue;
    }
    const old = existingProfiles.find(p => p.attributes.name === fullName);
    L(
      `  profile ${fullName} (${want.type}, bundle ${want.bundle()}${want.devices ? `, +${deviceIds.length} devices` : ''}): ${old ? `replace ${old.id}` : 'create'} → ${OPTS.profileSuffix ? '<scratch>' : `ios/${want.file}`}`,
    );
    plannedFiles.push(want.file);
  }
  if (!OPTS.profileSuffix)
    L(
      `  re-encrypt + commit: ${[`ios/${P12_FILE}.gpg`, ...plannedFiles.map(f => `ios/${f}.gpg`)].join(', ')} → PR to ${OPTS.repo}`,
    );
  else
    L(
      '  --profile-suffix set: writes scratch files only, does NOT touch ios/*.gpg or git.',
    );

  if (!OPTS.yes) {
    L(
      '\nNext (with --yes): mint cert → build+verify P12 → create profiles → re-encrypt → branch+commit+PR.',
    );
    L('Then, AFTER the PR merges: node scripts/ios-signing.mjs finalize --yes');
    return;
  }

  // Scratch/test mode: exercise only the profile-creation contract against an
  // existing valid cert. Never mints a cert, builds a P12, or touches git/.gpg.
  if (OPTS.profileSuffix) {
    const validCert = certs.filter(
      c => daysUntil(c.attributes.expirationDate) >= 0,
    )[0];
    if (!validCert)
      throw new Error(
        'Scratch mode needs an existing valid distribution cert to reference.',
      );
    loadState();
    await ensureProfiles({certId: validCert.id, deviceIds});
    clearState();
    L(
      `\nScratch run complete. Test profiles created (suffix "${OPTS.profileSuffix}") against cert ${validCert.id}; delete them manually. Nothing committed.`,
    );
    return;
  }

  // Guard before any local mutation.
  ensureGitReady();

  loadState();
  STATE.certType = certType;
  saveState();

  await ensureCertificate(OPTS.bundleId);
  const p12 = buildAndVerifyP12();
  // For a BYO P12 the cert lives on the account already: reference the newest
  // valid distribution cert for the profile relationship.
  const effCertId = STATE.byoP12
    ? (certs.filter(c => daysUntil(c.attributes.expirationDate) >= 0)[0] || {})
        .id
    : STATE.newCert.id;
  if (!effCertId)
    throw new Error(
      'No valid distribution cert id available for the profile relationship.',
    );
  await ensureProfiles({certId: effCertId, deviceIds});

  // Step 6 — re-encrypt the committed assets (overwrite the .gpg). Only the
  // profiles actually minted this run (the watch set is included only when its
  // App IDs are registered — see ensureProfiles' optional skip).
  fs.copyFileSync(p12.path, path.join(IOS_DIR, P12_FILE));
  STATE.p12PasswordForFinalize = p12.password;
  saveState();
  const mintedProfiles = PROFILES.filter(
    p => STATE.profiles[p.name + OPTS.profileSuffix],
  );
  const mintedFiles = mintedProfiles.map(p => p.file);
  for (const f of [P12_FILE, ...mintedFiles]) {
    const plain = path.join(IOS_DIR, f);
    gpgEncryptOverwrite(plain);
    fs.rmSync(plain, {force: true}); // scrub plaintext (gitignored anyway)
    L(`Re-encrypted ios/${f}.gpg`);
  }

  // Step 7 — branch, commit, push (explicit refspec — worktree branch tracks master), PR.
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14); // YYYYMMDDHHMMSS
  const branch = `automation/renew-ios-signing-${stamp}`;
  run('git', ['-C', ROOT, 'checkout', '-b', branch]);
  run('git', [
    '-C',
    ROOT,
    'add',
    `ios/${P12_FILE}.gpg`,
    ...mintedFiles.map(f => `ios/${f}.gpg`),
  ]);
  run('git', [
    '-C',
    ROOT,
    'commit',
    '-m',
    'chore(ios): renew expired signing certificate and provisioning profiles',
  ]);
  run('git', ['-C', ROOT, 'push', 'origin', `HEAD:refs/heads/${branch}`]);
  const prBody = [
    `Regenerates the expired iOS Apple Distribution certificate and the \`${mintedProfiles.map(p => p.name).join('` / `')}\` provisioning profiles via the App Store Connect API, and re-encrypts the committed \`ios/*.gpg\`.`,
    '',
    `New cert: \`${STATE.newCert ? STATE.newCert.id : 'BYO'}\`.`,
    '',
    '⚠️ After merge, run `node scripts/ios-signing.mjs finalize --yes` to rotate the `IOS_CERTIFICATE_PASSWORD` secret to the new P12 password and revoke the old expired cert.',
  ].join('\n');
  const prUrl = run('gh', [
    'pr',
    'create',
    '--repo',
    OPTS.repo,
    '--base',
    'master',
    '--head',
    branch,
    '--title',
    'chore(ios): renew expired signing assets',
    '--body',
    prBody,
    '--reviewer',
    'KirokuAdmin',
  ]).trim();

  L('\n──────── renew complete ────────');
  L(`PR:        ${prUrl}`);
  L(`Branch:    ${branch}`);
  if (STATE.newCert) L(`New cert:  ${STATE.newCert.id}`);
  L(
    `Old certs/profiles retained for finalize; new P12 password saved to ${path.relative(ROOT, STATE_FILE)} (gitignored, never printed).`,
  );
  L('AFTER MERGE → node scripts/ios-signing.mjs finalize --yes');
}

// ===========================================================================
// finalize (post-merge, irreversible)
// ===========================================================================
async function cmdFinalize() {
  loadState();
  if (!STATE.p12PasswordForFinalize && !STATE.byoP12)
    throw new Error(
      `No renew state found at ${path.relative(ROOT, STATE_FILE)} — nothing to finalize.`,
    );
  const password =
    STATE.p12PasswordForFinalize || (STATE.byoP12 && STATE.byoP12.password);

  L(
    OPTS.yes
      ? 'EXECUTING finalize (--yes).'
      : 'DRY RUN — pass --yes to execute.',
  );
  L('Plan:');
  L(
    `  - gh secret set IOS_CERTIFICATE_PASSWORD --repo ${OPTS.repo}  (to the new P12 password)`,
  );
  const expiredOld = [];
  if (STATE.newCert) {
    const all = await listDistributionCerts();
    for (const c of all) {
      if (
        c.id !== STATE.newCert.id &&
        daysUntil(c.attributes.expirationDate) < 0
      )
        expiredOld.push(c.id);
    }
    L(
      `  - revoke expired old dist certs: ${expiredOld.join(', ') || '(none)'}`,
    );
  }
  const oldProfiles = Object.values(STATE.oldProfiles || {});
  L(`  - delete old profiles: ${oldProfiles.join(', ') || '(none)'}`);

  if (!OPTS.yes) return;

  run(
    'gh',
    ['secret', 'set', 'IOS_CERTIFICATE_PASSWORD', '--repo', OPTS.repo],
    {input: password},
  );
  L('Rotated IOS_CERTIFICATE_PASSWORD ✓');
  for (const id of expiredOld) {
    await api('DELETE', `/v1/certificates/${id}`);
    L(`Revoked old cert ${id} ✓`);
  }
  for (const id of oldProfiles) {
    await api('DELETE', `/v1/profiles/${id}`).catch(() =>
      L(`Old profile ${id} already gone.`),
    );
    L(`Deleted old profile ${id} ✓`);
  }
  clearState();
  L('\nfinalize complete — re-run the deploy to confirm the iOS build signs.');
}

// ===========================================================================
// app-setup (one-time: re-bind the App Store profile to a new bundle id)
// ===========================================================================
// The sibling of adhoc-setup / watch-setup for the main `Kiroku` profile.
// `renew` also mints it, but couples that to rotating the distribution
// certificate; after a bundle-id change the cert is still valid and only the
// App ID binding is wrong. This registers the App ID (with the capabilities
// ios/kiroku/kiroku.entitlements declares) and re-mints ONLY `Kiroku` against
// the existing cert. Idempotent.
async function cmdAppSetup() {
  const main = PROFILES.find(p => p.name === 'Kiroku');
  const mainBundle = main.bundle();

  L(
    OPTS.yes
      ? 'EXECUTING app-setup (--yes).\n'
      : 'DRY RUN: no changes will be made (pass --yes to execute).\n',
  );

  // Step 0: survey.
  const deviceIds = await listEnabledDeviceIds();
  const validCert = (await listDistributionCerts())
    .filter(c => daysUntil(c.attributes.expirationDate) >= 0)
    .sort(
      (a, b) =>
        new Date(b.attributes.expirationDate) -
        new Date(a.attributes.expirationDate),
    )[0];
  const existingBundle = await findBundleResource(mainBundle);
  const existingProfile = (await listManagedProfiles()).find(
    p => p.attributes.name === `Kiroku${OPTS.profileSuffix}`,
  );

  L('Plan:');
  L(
    `  App Store App ID:  ${mainBundle} ${existingBundle ? `(exists ${existingBundle.id})` : '→ CREATE'}`,
  );
  L(
    '  capabilities:      Push Notifications, Sign in with Apple, Associated Domains',
  );
  L(
    `  signing cert:      ${validCert ? `${validCert.id} (${validCert.attributes.certificateType}, ${daysUntil(validCert.attributes.expirationDate)}d left)` : '✗ NONE valid'}`,
  );
  L(
    `  Kiroku profile:    ${existingProfile ? `replace ${existingProfile.id}` : 'create'} → ios/${main.file}`,
  );
  L(
    '  re-encrypt:        ios/Kiroku.mobileprovision.gpg (review + commit it yourself, no git here)',
  );

  if (!validCert)
    throw new Error(
      'No valid Apple Distribution certificate on the account. Run `renew --yes` first, then re-run app-setup.',
    );

  if (!OPTS.yes) {
    L(
      '\nNext (with --yes): create App ID + capabilities → mint Kiroku bound to it → re-encrypt ios/Kiroku.mobileprovision.gpg.',
    );
    return;
  }

  // Step 1: App ID + capabilities (idempotent).
  const bundleResId = await ensureBundleId(mainBundle, 'Kiroku App identifier');
  await ensureBundleCapabilities(bundleResId, [
    {type: 'PUSH_NOTIFICATIONS'},
    // `applinks:app.kiroku.cz` in kiroku.entitlements (personal friend invite
    // links). A profile minted without it fails manual signing.
    {type: 'ASSOCIATED_DOMAINS'},
    {
      // PRIMARY_APP_CONSENT makes this App ID its OWN Sign in with Apple
      // primary, which is the right default for a new app and the wrong one
      // for a rename. Apple scopes the `sub` it returns to the primary App ID,
      // so a user who signed in under the old bundle id comes back with a
      // different `sub`, which Firebase reads as a different account. The
      // alternative is grouping this App ID under the old one as primary, in
      // the portal's "Group with an existing primary App ID". Kiroku has never
      // shipped publicly, so the exposed population is TestFlight testers with
      // an apple.com provider linked, not real users. This is inherited from
      // adhoc-setup, where it is correct because the ad-hoc build is a separate
      // app that never shares accounts. Decide it deliberately before --yes.
      type: 'APPLE_ID_AUTH',
      settings: [
        {
          key: 'APPLE_ID_AUTH_APP_CONSENT',
          options: [{key: 'PRIMARY_APP_CONSENT'}],
        },
      ],
    },
  ]);
  bundleResCache.set(mainBundle, bundleResId);

  // Step 2: mint ONLY the Kiroku profile against the valid dist cert.
  loadState();
  await ensureProfiles({
    certId: validCert.id,
    deviceIds,
    only: new Set(['Kiroku']),
  });
  clearState();

  // Step 3: re-encrypt the committed asset, scrub the plaintext.
  const plain = path.join(IOS_DIR, main.file);
  if (!fs.existsSync(plain))
    throw new Error(
      `Expected a freshly minted ${plain}, but it is missing. Profile creation failed.`,
    );
  gpgEncryptOverwrite(plain);
  fs.rmSync(plain, {force: true});
  L(`\nRe-encrypted ios/${main.file}.gpg ✓`);
  L(
    'Review `git diff --stat` and commit ios/Kiroku.mobileprovision.gpg with the bundle-id change.',
  );
}

// ===========================================================================
// adhoc-setup (one-time: side-by-side install of the ad-hoc build)
// ===========================================================================
async function cmdAdhocSetup() {
  const adhoc = PROFILES.find(p => p.name === 'Kiroku_AdHoc');
  const adhocBundle = adhoc.bundle();

  L(
    OPTS.yes
      ? 'EXECUTING adhoc-setup (--yes).\n'
      : 'DRY RUN — no changes will be made (pass --yes to execute).\n',
  );

  // Step 0 — survey.
  const deviceIds = await listEnabledDeviceIds();
  const validCert = (await listDistributionCerts())
    .filter(c => daysUntil(c.attributes.expirationDate) >= 0)
    .sort(
      (a, b) =>
        new Date(b.attributes.expirationDate) -
        new Date(a.attributes.expirationDate),
    )[0];
  const existingBundle = await findBundleResource(adhocBundle);
  const existingProfile = (await listManagedProfiles()).find(
    p => p.attributes.name === `Kiroku_AdHoc${OPTS.profileSuffix}`,
  );

  L('Plan:');
  L(
    `  ad-hoc App ID:     ${adhocBundle} ${existingBundle ? `(exists ${existingBundle.id})` : '→ CREATE'}`,
  );
  L(
    '  capabilities:      Push Notifications, Sign in with Apple, Associated Domains',
  );
  L(`  enabled devices:   ${deviceIds.length}`);
  L(
    `  signing cert:      ${validCert ? `${validCert.id} (${validCert.attributes.certificateType}, ${daysUntil(validCert.attributes.expirationDate)}d left)` : '✗ NONE valid'}`,
  );
  L(
    `  Kiroku_AdHoc prof: ${existingProfile ? `replace ${existingProfile.id}` : 'create'} → ios/${adhoc.file}`,
  );
  L(
    '  re-encrypt:        ios/Kiroku_AdHoc.mobileprovision.gpg (review + commit it yourself — no git here)',
  );

  if (!validCert)
    throw new Error(
      'No valid Apple Distribution certificate on the account — run `renew --yes` first, then re-run adhoc-setup.',
    );

  if (!OPTS.yes) {
    L(
      '\nNext (with --yes): create App ID + capabilities → mint Kiroku_AdHoc bound to the .adhoc id → re-encrypt ios/Kiroku_AdHoc.mobileprovision.gpg.',
    );
    return;
  }

  // Step 1 — App ID + capabilities (idempotent).
  const bundleResId = await ensureBundleId(adhocBundle, 'Kiroku AdHoc');
  await ensureBundleCapabilities(bundleResId, [
    {type: 'PUSH_NOTIFICATIONS'},
    // The ad-hoc build shares kiroku.entitlements, so it needs this too.
    {type: 'ASSOCIATED_DOMAINS'},
    {
      type: 'APPLE_ID_AUTH',
      // "Enable as a primary App ID" — the default Sign in with Apple config.
      settings: [
        {
          key: 'APPLE_ID_AUTH_APP_CONSENT',
          options: [{key: 'PRIMARY_APP_CONSENT'}],
        },
      ],
    },
  ]);
  bundleResCache.set(adhocBundle, bundleResId);

  // Step 2 — mint ONLY the Kiroku_AdHoc profile against the valid dist cert.
  // (ensureProfiles deletes + recreates if a same-named profile already exists,
  // so the old id-bound Kiroku_AdHoc is replaced by the .adhoc-bound one.)
  loadState();
  await ensureProfiles({
    certId: validCert.id,
    deviceIds,
    only: new Set(['Kiroku_AdHoc']),
  });
  clearState();

  // Step 3 — re-encrypt the committed asset, scrub the plaintext.
  const plain = path.join(IOS_DIR, adhoc.file);
  if (!fs.existsSync(plain))
    throw new Error(
      `Expected a freshly minted ${plain}, but it is missing — profile creation failed.`,
    );
  gpgEncryptOverwrite(plain);
  fs.rmSync(plain, {force: true});
  L(`\nRe-encrypted ios/${adhoc.file}.gpg ✓`);
  L(
    'Review `git diff --stat` and commit ios/Kiroku_AdHoc.mobileprovision.gpg with the coexistence change.',
  );
}

// ===========================================================================
// watch-setup (one-time: register the watch App IDs + mint the watch profiles)
// ===========================================================================
// Mint the watch development profile (one-off; NOT part of the distribution
// `renew` set — it needs a separate Apple Development cert). Replaces a
// same-named profile if one already exists.
async function mintWatchDevProfile(devCertId, bundleResId, deviceIds) {
  const name = WATCH_DEV_PROFILE.name + OPTS.profileSuffix;
  const existing = (await apiList('/v1/profiles?limit=200')).find(
    p => p.attributes.name === name,
  );
  if (existing) await api('DELETE', `/v1/profiles/${existing.id}`);
  const res = await api('POST', '/v1/profiles', {
    data: {
      type: 'profiles',
      attributes: {name, profileType: WATCH_DEV_PROFILE.type},
      relationships: {
        bundleId: {data: {type: 'bundleIds', id: bundleResId}},
        certificates: {data: [{type: 'certificates', id: devCertId}]},
        devices: {data: deviceIds.map(id => ({type: 'devices', id}))},
      },
    },
  });
  const outPath = path.join(IOS_DIR, WATCH_DEV_PROFILE.file);
  fs.writeFileSync(
    outPath,
    Buffer.from(res.data.attributes.profileContent, 'base64'),
  );
  L(
    `Created profile ${name} (${res.data.id}) → ${path.relative(ROOT, outPath)}`,
  );
  return outPath;
}

async function cmdWatchSetup() {
  const watchStore = PROFILES.find(p => p.name === 'KirokuWatch');
  const watchAdhoc = PROFILES.find(p => p.name === 'KirokuWatch_AdHoc');
  const watchBundle = watchStore.bundle();
  const watchAdhocBundle = watchAdhoc.bundle();
  const newest = list =>
    list
      .filter(c => daysUntil(c.attributes.expirationDate) >= 0)
      .sort(
        (a, b) =>
          new Date(b.attributes.expirationDate) -
          new Date(a.attributes.expirationDate),
      )[0];

  L(
    OPTS.yes
      ? 'EXECUTING watch-setup (--yes).\n'
      : 'DRY RUN — no changes will be made (pass --yes to execute).\n',
  );

  // Step 0 — survey.
  const deviceIds = await listEnabledDeviceIds();
  const validCert = newest(await listDistributionCerts());
  const devCert = newest(await listDevelopmentCerts());
  const existingStoreBundle = await findBundleResource(watchBundle);
  const existingAdhocBundle = await findBundleResource(watchAdhocBundle);
  const managed = await listManagedProfiles();
  const prof = n =>
    managed.find(p => p.attributes.name === n + OPTS.profileSuffix);

  L('Plan:');
  L(
    `  watch App ID:        ${watchBundle} ${existingStoreBundle ? `(exists ${existingStoreBundle.id})` : '→ CREATE'}`,
  );
  L(
    `  watch ad-hoc App ID: ${watchAdhocBundle} ${existingAdhocBundle ? `(exists ${existingAdhocBundle.id})` : '→ CREATE'}`,
  );
  L(
    '  capabilities:        none (the MVP watch gets its token from the phone)',
  );
  L(`  enabled devices:     ${deviceIds.length}`);
  L(
    `  distribution cert:   ${validCert ? `${validCert.id} (${validCert.attributes.certificateType}, ${daysUntil(validCert.attributes.expirationDate)}d left)` : '✗ NONE valid'}`,
  );
  L(
    `  development cert:    ${devCert ? `${devCert.id} (${devCert.attributes.certificateType}, ${daysUntil(devCert.attributes.expirationDate)}d left)` : '— none → KirokuWatch_Development will be skipped'}`,
  );
  L(
    `  KirokuWatch (store): ${prof('KirokuWatch') ? `replace ${prof('KirokuWatch').id}` : 'create'} → ios/${watchStore.file}`,
  );
  L(
    `  KirokuWatch_AdHoc:   ${prof('KirokuWatch_AdHoc') ? `replace ${prof('KirokuWatch_AdHoc').id}` : 'create'} → ios/${watchAdhoc.file}`,
  );
  L(
    `  KirokuWatch_Devel.:  ${devCert ? `${prof('KirokuWatch_Development') ? `replace ${prof('KirokuWatch_Development').id}` : 'create'} → ios/${WATCH_DEV_PROFILE.file}` : 'SKIP (no Apple Development cert)'}`,
  );
  L(
    '  re-encrypt:          the minted ios/KirokuWatch*.mobileprovision.gpg (review + commit yourself — no git here)',
  );

  if (!validCert)
    throw new Error(
      'No valid Apple Distribution certificate on the account — run `renew --yes` first, then re-run watch-setup.',
    );

  if (!OPTS.yes) {
    L(
      '\nNext (with --yes): create the 2 watch App IDs → mint KirokuWatch + KirokuWatch_AdHoc (and KirokuWatch_Development if a dev cert exists) → re-encrypt the watch .gpg files.',
    );
    L(
      'Then commit the new ios/KirokuWatch*.mobileprovision.gpg. Future `renew` runs keep the two distribution watch profiles fresh automatically.',
    );
    return;
  }

  // Step 1 — register both watch App IDs (no capabilities) + seed the cache so
  // ensureProfiles' optional-skip resolves them from cache.
  const storeResId = await ensureBundleId(watchBundle, 'Kiroku Watch');
  const adhocResId = await ensureBundleId(
    watchAdhocBundle,
    'Kiroku Watch AdHoc',
  );
  bundleResCache.set(watchBundle, storeResId);
  bundleResCache.set(watchAdhocBundle, adhocResId);

  // Step 2 — mint the two distribution watch profiles against the valid cert.
  loadState();
  await ensureProfiles({
    certId: validCert.id,
    deviceIds,
    only: new Set(['KirokuWatch', 'KirokuWatch_AdHoc']),
  });
  clearState();

  // Step 3 — best-effort development profile (local Debug builds). Needs a
  // separate Apple Development cert; skipped with a clear note when absent.
  const reencrypt = [watchStore.file, watchAdhoc.file];
  if (devCert) {
    const devFile = await mintWatchDevProfile(
      devCert.id,
      storeResId,
      deviceIds,
    );
    reencrypt.push(path.basename(devFile));
  } else {
    L(
      '\nKirokuWatch_Development: SKIPPED — no Apple Development certificate on the account.\n  Local Debug watch builds need it; create one (Xcode → Settings → Accounts → Manage Certificates → +) and re-run watch-setup, or let Xcode auto-manage Debug signing.',
    );
  }

  // Step 4 — re-encrypt every minted profile, scrub the plaintext.
  L('');
  for (const file of reencrypt) {
    const plain = path.join(IOS_DIR, file);
    if (!fs.existsSync(plain))
      throw new Error(
        `Expected a freshly minted ${plain}, but it is missing — profile creation failed.`,
      );
    gpgEncryptOverwrite(plain);
    fs.rmSync(plain, {force: true});
    L(`Re-encrypted ios/${file}.gpg ✓`);
  }
  L(
    '\nReview `git diff --stat` and commit the new ios/KirokuWatch*.mobileprovision.gpg.\nFuture `renew` runs now cover KirokuWatch + KirokuWatch_AdHoc automatically.',
  );
}

/** One-time setup for the Live Activity widget extension (Sessions v2 W4). */
function cmdLiveActivitySetup() {
  return setUpExtension({
    command: 'liveactivity-setup',
    profile: 'KirokuLiveActivity',
    title: 'Live Activity',
    capabilities:
      'none (a WidgetKit extension needs no entitlements; the app keeps the APNs one)',
  });
}

/** One-time setup for the watch's own WidgetKit extension. */
function cmdWatchWidgetsSetup() {
  return setUpExtension({
    command: 'watch-widgets-setup',
    profile: 'KirokuWatchWidgets',
    title: 'Watch Widgets',
    capabilities:
      'none (every profile already allows the keychain groups of its own team)',
  });
}

/**
 * Sets up an embedded WidgetKit extension. Mirrors `watch-setup`: register the
 * two App IDs, mint the two distribution profiles CI consumes (`profile` and
 * `profile` + "_AdHoc"), re-encrypt them, leave git alone. No development
 * profile, because an extension's Debug configurations sign automatically.
 */
async function setUpExtension({command, profile, title, capabilities}) {
  const store = PROFILES.find(p => p.name === profile);
  const adhoc = PROFILES.find(p => p.name === `${profile}_AdHoc`);
  const storeBundle = store.bundle();
  const adhocBundle = adhoc.bundle();
  const newest = list =>
    list
      .filter(c => daysUntil(c.attributes.expirationDate) >= 0)
      .sort(
        (a, b) =>
          new Date(b.attributes.expirationDate) -
          new Date(a.attributes.expirationDate),
      )[0];

  L(
    OPTS.yes
      ? `EXECUTING ${command} (--yes).\n`
      : 'DRY RUN: no changes will be made (pass --yes to execute).\n',
  );

  const deviceIds = await listEnabledDeviceIds();
  const validCert = newest(await listDistributionCerts());
  const existingStoreBundle = await findBundleResource(storeBundle);
  const existingAdhocBundle = await findBundleResource(adhocBundle);
  const managed = await listManagedProfiles();
  const prof = n =>
    managed.find(p => p.attributes.name === n + OPTS.profileSuffix);

  L('Plan:');
  L(
    `  widget App ID:        ${storeBundle} ${existingStoreBundle ? `(exists ${existingStoreBundle.id})` : '→ CREATE'}`,
  );
  L(
    `  widget ad-hoc App ID: ${adhocBundle} ${existingAdhocBundle ? `(exists ${existingAdhocBundle.id})` : '→ CREATE'}`,
  );
  L(`  capabilities:         ${capabilities}`);
  L(`  enabled devices:      ${deviceIds.length}`);
  L(
    `  distribution cert:    ${validCert ? `${validCert.id} (${validCert.attributes.certificateType}, ${daysUntil(validCert.attributes.expirationDate)}d left)` : '✗ NONE valid'}`,
  );
  L(
    `${`  ${store.name}:`.padEnd(24)}${prof(store.name) ? `replace ${prof(store.name).id}` : 'create'} → ios/${store.file}`,
  );
  L(
    `  ..._AdHoc:            ${prof(adhoc.name) ? `replace ${prof(adhoc.name).id}` : 'create'} → ios/${adhoc.file}`,
  );
  L(
    `  re-encrypt:           the minted ios/${profile}*.mobileprovision.gpg (review + commit yourself; no git here)`,
  );

  if (!validCert)
    throw new Error(
      `No valid Apple Distribution certificate on the account. Run \`renew --yes\` first, then re-run ${command}.`,
    );

  if (!OPTS.yes) {
    L(
      `\nNext (with --yes): create the 2 widget App IDs → mint ${store.name} + ${adhoc.name} → re-encrypt the two .gpg files.`,
    );
    L(
      `Then commit the new ios/${profile}*.mobileprovision.gpg. Future \`renew\` runs keep both fresh automatically.`,
    );
    return;
  }

  const storeResId = await ensureBundleId(storeBundle, `Kiroku ${title}`);
  const adhocResId = await ensureBundleId(adhocBundle, `Kiroku ${title} AdHoc`);
  bundleResCache.set(storeBundle, storeResId);
  bundleResCache.set(adhocBundle, adhocResId);

  loadState();
  await ensureProfiles({
    certId: validCert.id,
    deviceIds,
    only: new Set([store.name, adhoc.name]),
  });
  clearState();

  L('');
  for (const file of [store.file, adhoc.file]) {
    const plain = path.join(IOS_DIR, file);
    if (!fs.existsSync(plain))
      throw new Error(
        `Expected a freshly minted ${plain}, but it is missing: profile creation failed.`,
      );
    gpgEncryptOverwrite(plain);
    fs.rmSync(plain, {force: true});
    L(`Re-encrypted ios/${file}.gpg ✓`);
  }
  L(
    `\nReview \`git diff --stat\` and commit the new ios/${profile}*.mobileprovision.gpg.\nFuture \`renew\` runs now cover both ${title} profiles automatically.`,
  );
}

// ---- main -----------------------------------------------------------------
(async () => {
  if (OPTS.help || !cmd) return usage();
  TOKEN = mintToken(loadKey());

  if (cmd === 'check') return cmdCheck();
  if (cmd === 'renew') return cmdRenew();
  if (cmd === 'finalize') return cmdFinalize();
  if (cmd === 'app-setup') return cmdAppSetup();
  if (cmd === 'adhoc-setup') return cmdAdhocSetup();
  if (cmd === 'watch-setup') return cmdWatchSetup();
  if (cmd === 'liveactivity-setup') return cmdLiveActivitySetup();
  if (cmd === 'watch-widgets-setup') return cmdWatchWidgetsSetup();
  usage();
  process.exitCode = 1;
})()
  .catch(e => {
    console.error('ERROR', e.message);
    process.exit(1);
  })
  .finally(cleanupTmp);
