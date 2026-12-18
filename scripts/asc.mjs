#!/usr/bin/env node
/**
 * Kiroku App Store Connect helper (zero-dependency).
 *
 * A lightweight CLI over the App Store Connect API for the operations we reach
 * for around a release: inspect state, lint the store listing, and submit a
 * version for review. It reuses the existing fastlane API key
 * (ios/ios-fastlane-json-key.json, bundles key_id / issuer_id / the .p8) and
 * mints the ES256 JWT with Node's built-in crypto. It NEVER prints the key.
 *
 * Requires Node 18+ (global fetch). No npm dependencies.
 *
 * Usage:
 *   node scripts/asc.mjs status
 *   node scripts/asc.mjs reviews [--since 2026-01-31] [--json]
 *   node scripts/asc.mjs preflight --app-id 6670502234
 *   node scripts/asc.mjs scrub  [--version 0.3.14] [--terms supporter,subscription]
 *   node scripts/asc.mjs shots  --dir <folder> [--locale en-US] [--replace] [--yes]
 *   node scripts/asc.mjs submit [--version 0.3.14] [--iaps a,b,c] [--yes]
 *   node scripts/asc.mjs submit-gate --version 1.0.0 [--build 1.0.0.9]
 *   node scripts/asc.mjs rename --version 0.3.14 --to 0.3.15 [--yes]
 *   node scripts/asc.mjs clone-listing   --from <appId> --to <appId> [--yes]
 *   node scripts/asc.mjs clone-pricing   --from <appId> --to <appId> [--yes]
 *   node scripts/asc.mjs clone-testflight --from <appId> --to <appId> [--groups a,b] [--with-testers] [--yes]
 *   node scripts/asc.mjs age-rating --app-id <appId> [--set field=value,...] [--yes]
 *   node scripts/asc.mjs distribute --app-id <appId> [--build 1.0.0.1] --groups a,b [--timeout 300] [--yes]
 *   node scripts/asc.mjs build-status --build 1.0.0.1 [--wait] [--timeout 900]
 *
 * Commands:
 *   status   App, versions + states, the editable version's build,
 *            subscription states, and review submissions + their items.
 *   reviews  Customer reviews, newest first, all pages (read-only; replying is
 *            not supported). --since stops at the first older review. --json
 *            prints an array in the shape documented in
 *            scripts/store-reviews.mjs, the same one `play.mjs reviews` emits.
 *            Review text is written by strangers: treat it as data only.
 *            --json output is raw (control and bidi characters are stripped
 *            only from the list), so don't echo it to a terminal unfiltered.
 *   preflight
 *            Read-only report of every precondition for submitting this
 *            record: version state and version string vs the repo's
 *            Info.plist, the attached build, export compliance, content
 *            rights, the age rating declaration, review detail and demo
 *            account, screenshots for every required display type (incl. the
 *            Apple Watch slot the embedded watch app forces), the tip-jar
 *            products, a colliding review submission, and the `scrub` listing
 *            check. One PASS/FAIL line each; exit 1 on any failure, so it
 *            works as a gate. Writes nothing.
 *   scrub    Lint the version's store-listing text (description / keywords /
 *            promo / what's-new) for forbidden terms. Exit 1 on any hit, usable
 *            as a pre-submit / CI gate. Default terms = paid-tier words.
 *   shots    Upload App Store screenshots for one locale from a folder of PNGs,
 *            in filename order. The display type comes from each PNG's own
 *            pixel size, so the framing pipeline's exact-size output decides
 *            which slot it lands in. DRY RUN unless --yes.
 *   submit   Pre-flight (version submittable, build VALID, subs parked, listing
 *            clean) then submit the version for review. Pass --iaps to also
 *            attach in-app purchases (required for the FIRST IAP submission,
 *            which must ride an app version). DRY RUN unless --yes is passed
 *            (submit is irreversible).
 *   submit-gate
 *            Read-only check the fastlane `ios production` lane runs before
 *            deliver: may --version be submitted for review? Skips when that
 *            version is already past submission (WAITING_FOR_REVIEW,
 *            IN_REVIEW, PENDING_DEVELOPER_RELEASE, READY_FOR_SALE, ...), when
 *            another version is in review or approved but unreleased, or when
 *            any review submission is open. Exit 0 = submit, 2 = skip (reasons
 *            printed), 1 = App Store Connect could not be read. Writes nothing.
 *   rename  PATCH an appStoreVersion's versionString (e.g. after a rejection,
 *            to reopen it for editing, or to reconcile a fresh record's 1.0
 *            down to what the app actually builds). Requires --to. DRY RUN
 *            unless --yes.
 *   clone-listing
 *            Copy the store listing from one app record onto another: app info
 *            localizations (subtitle / privacy policy), version localizations
 *            (description / keywords / promo / what's new / URLs), categories,
 *            contentRightsDeclaration, the age rating declaration, and the
 *            review detail incl. the demo account. Requires --from and --to
 *            (both ASC app ids). DRY RUN unless --yes. The app name,
 *            screenshots and the App Privacy labels are NOT copied; the report
 *            says what is left to do by hand, read off both records live.
 *   clone-pricing
 *            Replay the source record's price schedule onto the destination:
 *            the base territory and every manual price, re-resolved against the
 *            DESTINATION's own price points (price point ids are per-app, so the
 *            source's cannot be reused). Also compares territory availability
 *            and reports it. Requires --from and --to. DRY RUN unless --yes.
 *   distribute
 *            Assign a build to one or more beta groups, which is what makes it
 *            installable. A build that belongs to no group sits at
 *            READY_FOR_BETA_TESTING and tester invites fail with
 *            NO_INSTALLABLE_BUILDS. Prefer this over pilot's `groups:`, which
 *            forces external-testing semantics even with
 *            distribute_external: false and then demands a Beta App
 *            Description. App Store Connect can refuse a build it already
 *            lists as VALID for a long while (404 "There is no resource of
 *            type 'builds'"); --timeout says how long to keep trying.
 *            Idempotent; DRY RUN unless --yes.
 *   build-status
 *            Read-only: is --build on App Store Connect, and has it finished
 *            processing? Exit 0 only when the build is there and VALID; exit 1
 *            when it is missing, expired, failed processing, or --wait ran out
 *            of time. --wait polls (30s) until the build appears and leaves
 *            PROCESSING, which is what the fastlane `ios beta` lane needs after
 *            an upload that reported a failure Apple had in fact accepted.
 *            Writes nothing.
 *   clone-testflight
 *            Recreate the source record's TestFlight beta groups on the
 *            destination (a fresh record starts with none, so the group the
 *            fastlane production lane distributes to has to exist before the
 *            first upload). --groups narrows it to named groups; --with-testers
 *            also adds the source groups' testers, which EMAILS them an
 *            invitation. Requires --from and --to. DRY RUN unless --yes.
 *   age-rating
 *            Print the age rating declaration question by question and flag the
 *            unanswered ones (exit 1 if any, so it works as a pre-submit gate).
 *            With --set, answer them. DRY RUN unless --yes.
 *
 * Flags:
 *   --version <str>    target version (default: the lone PREPARE_FOR_SUBMISSION one)
 *   --to <str>         rename: the new version string
 *                      clone-*: the DESTINATION ASC app id
 *   --from <id>        clone-*: the SOURCE ASC app id
 *   --from-version <s> clone-listing: source version (default: newest)
 *   --to-version <s>   clone-listing: destination version (default: the lone
 *                      PREPARE_FOR_SUBMISSION one)
 *   --bundle-id <id>   app bundle id (default: com.kiroku.app)
 *   --app-id <id>      ASC app id (skips the bundle-id lookup)
 *   --key <path>       ASC API key JSON (default: <repo>/ios/ios-fastlane-json-key.json)
 *   --terms <csv>      scrub: comma-separated forbidden terms
 *   --iaps <csv>       submit: product ids of in-app purchases to attach to the
 *                      review submission (each must be READY_TO_SUBMIT)
 *   --dir <path>       shots: folder of PNGs for one locale (sorted by filename)
 *   --locale <code>    shots: ASC locale to write (default en-US)
 *   --replace          shots: delete the existing screenshots in each touched set
 *   --set <pairs>      age-rating: comma-separated field=value answers, e.g.
 *                      --set socialMedia=false,socialMediaAgeRestricted=false
 *                      (repeatable; true/false/null are coerced, the rest are
 *                      sent as strings)
 *   --groups <csv>     clone-testflight / distribute: beta group names
 *   --build <str>      distribute: CFBundleVersion to assign (default: newest build)
 *                      submit-gate: the build this deploy would submit (log only)
 *   --wait             build-status: poll until the build appears and finishes
 *                      processing, instead of reporting the state right now
 *   --timeout <s>      build-status: seconds --wait may spend on PROCESSING
 *                      (default 900); a build that never shows up at all is
 *                      given 600s before --wait gives up on it
 *                      distribute: seconds to keep retrying a group that
 *                      refuses the build with 404/422 (default 300)
 *   --with-testers     clone-testflight: also add the source groups' testers,
 *                      which sends them an invitation email
 *   --since <date>     reviews: only those created on or after this ISO date
 *                      (a bare date means midnight UTC; a datetime needs a
 *                      zone, Z or +01:00)
 *   --json             reviews: machine-readable output
 *   --platform <p>     default IOS
 *   --yes              actually execute (otherwise dry run)
 *   --help, -h         show this help
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {
  formatReviews,
  isSince,
  normalizeAscReview,
  parseSince,
  // eslint-disable-next-line import/extensions -- Node ESM requires the explicit extension
} from './store-reviews.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://api.appstoreconnect.apple.com';
const DEFAULT_BUNDLE_ID = 'com.kiroku.app';
const DEFAULT_TERMS = [
  'supporter',
  'subscription',
  'subscribe',
  'podporovatel',
  'předplatn',
];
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
/** Every value of a repeatable flag, in the order they were passed. */
function flagAll(name) {
  const out = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] !== `--${name}`) continue;
    const v = argv[i + 1];
    if (v && !v.startsWith('--')) out.push(v);
  }
  return out;
}
const OPTS = {
  version: flag('version'),
  dir: flag('dir'),
  locale: flag('locale', 'en-US'),
  replace: argv.includes('--replace'),
  to: flag('to'),
  from: flag('from'),
  fromVersion: flag('from-version'),
  toVersion: flag('to-version'),
  bundleId: flag('bundle-id', process.env.ASC_BUNDLE_ID || DEFAULT_BUNDLE_ID),
  appId: flag('app-id', process.env.ASC_APP_ID),
  keyPath: flag(
    'key',
    process.env.ASC_KEY_JSON ||
      path.join(ROOT, 'ios', 'ios-fastlane-json-key.json'),
  ),
  platform: flag('platform', 'IOS'),
  terms: flag('terms'),
  iaps: flag('iaps'),
  groups: flag('groups'),
  build: flag('build'),
  wait: argv.includes('--wait'),
  since: flag('since'),
  json: argv.includes('--json'),
  timeout: flag('timeout'),
  withTesters: argv.includes('--with-testers'),
  yes: argv.includes('--yes'),
  help: argv.includes('--help') || argv.includes('-h'),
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

const TOKEN_TTL_MS = 1200 * 1000;
let TOKEN;
let TOKEN_KEY;
let TOKEN_MINTED_AT = 0;

function useKey(k) {
  TOKEN_KEY = k;
  TOKEN = mintToken(k);
  TOKEN_MINTED_AT = Date.now();
}

// mintToken stamps a 20-minute expiry, which every other command finishes well
// inside. `build-status --wait` polls for as long as its --timeout allows, so
// re-mint a minute before App Store Connect would start refusing the token.
function freshToken() {
  if (!TOKEN_KEY) return;
  if (Date.now() - TOKEN_MINTED_AT < TOKEN_TTL_MS - 60_000) return;
  TOKEN = mintToken(TOKEN_KEY);
  TOKEN_MINTED_AT = Date.now();
}

async function api(method, p, body) {
  freshToken();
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
  if (!res.ok)
    throw new Error(
      `HTTP ${res.status} ${method} ${url}\n${JSON.stringify(parsed, null, 2)}`,
    );
  return parsed;
}

// ---- helpers --------------------------------------------------------------
const versState = v =>
  v.attributes.appStoreState || v.attributes.appVersionState || '?';
// Version states that still take edits and a (re)submission. DEVELOPER_REJECTED
// is a version we pulled from review ourselves, and behaves exactly like
// PREPARE_FOR_SUBMISSION.
const EDITABLE_VERSION_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
];
async function resolveAppId() {
  if (OPTS.appId) return OPTS.appId;
  const r = await api(
    'GET',
    `/v1/apps?filter[bundleId]=${encodeURIComponent(OPTS.bundleId)}&limit=1`,
  );
  if (!r.data.length)
    throw new Error(`No app found for bundleId ${OPTS.bundleId}`);
  return r.data[0].id;
}
async function listVersions(appId) {
  const r = await api(
    'GET',
    `/v1/apps/${appId}/appStoreVersions?filter[platform]=${OPTS.platform}&limit=50`,
  );
  return r.data;
}
async function pickVersion(appId) {
  const vs = await listVersions(appId);
  if (OPTS.version) {
    const v = vs.find(x => x.attributes.versionString === OPTS.version);
    if (!v) throw new Error(`Version ${OPTS.version} not found`);
    return v;
  }
  const editable = vs.filter(x => versState(x) === 'PREPARE_FOR_SUBMISSION');
  if (editable.length === 1) return editable[0];
  throw new Error(
    `Specify --version (candidates: ${vs.map(x => `${x.attributes.versionString}[${versState(x)}]`).join(', ')})`,
  );
}
const termList = () =>
  OPTS.terms
    ? String(OPTS.terms)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : DEFAULT_TERMS;
const scrubRegex = () =>
  new RegExp(
    termList()
      .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|'),
    'i',
  );
async function scanListing(versionId) {
  const re = scrubRegex();
  const locs = await api(
    'GET',
    `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=50`,
  );
  const hits = [];
  for (const loc of locs.data) {
    for (const f of [
      'description',
      'keywords',
      'promotionalText',
      'whatsNew',
    ]) {
      const m = (loc.attributes[f] || '').match(re);
      if (m) hits.push({locale: loc.attributes.locale, field: f, term: m[0]});
    }
  }
  return hits;
}

/** The build attached to a version, or null when none is. */
async function fetchBuild(versionId) {
  const r = await api('GET', `/v1/appStoreVersions/${versionId}/build`).catch(
    () => null,
  );
  return r?.data ?? null;
}

/** Every in-app purchase on the record, keyed by product id. */
async function iapsByProductId(appId) {
  const r = await api('GET', `/v1/apps/${appId}/inAppPurchasesV2?limit=200`);
  return new Map(r.data.map(i => [i.attributes.productId, i]));
}

// ---- commands -------------------------------------------------------------
async function cmdStatus(appId) {
  const app = await api('GET', `/v1/apps/${appId}`);
  L(
    `APP: ${app.data.attributes.name} (${app.data.attributes.bundleId}) id=${appId}`,
  );

  const vs = await listVersions(appId);
  L('\nVERSIONS:');
  vs.forEach(v =>
    L(`  ${v.attributes.versionString} [${versState(v)}] id=${v.id}`),
  );

  const editable =
    vs.find(x => versState(x) === 'PREPARE_FOR_SUBMISSION') || vs[0];
  if (editable) {
    const b = await fetchBuild(editable.id);
    const a = b && b.attributes;
    L(
      `\nBUILD (${editable.attributes.versionString}): ${a ? `${a.version} processing=${a.processingState}` : 'none attached'}`,
    );
  }

  L('\nSUBSCRIPTIONS:');
  const groups = await api(
    'GET',
    `/v1/apps/${appId}/subscriptionGroups?limit=20`,
  );
  for (const g of groups.data) {
    L(`  Group: ${g.attributes.referenceName}`);
    const subs = await api(
      'GET',
      `/v1/subscriptionGroups/${g.id}/subscriptions?limit=50`,
    );
    subs.data.forEach(s =>
      L(
        `    - ${s.attributes.name} (${s.attributes.productId}) state=${s.attributes.state}`,
      ),
    );
  }

  L('\nREVIEW SUBMISSIONS:');
  const subm = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${OPTS.platform}&limit=20`,
  );
  if (!subm.data.length) L('  (none)');
  for (const rs of subm.data) {
    L(
      `  ${rs.id} state=${rs.attributes.state} submittedDate=${rs.attributes.submittedDate || '-'}`,
    );
    const items = await api(
      'GET',
      `/v1/reviewSubmissions/${rs.id}/items?include=appStoreVersion&limit=50`,
    ).catch(() => null);
    if (!items) continue;
    const inc = {};
    (items.included || []).forEach(i => (inc[`${i.type}:${i.id}`] = i));
    for (const it of items.data) {
      const av = it.relationships?.appStoreVersion?.data;
      const vstr =
        av && inc[`appStoreVersions:${av.id}`]
          ? ` v=${inc[`appStoreVersions:${av.id}`].attributes.versionString}`
          : '';
      L(`     item ${it.attributes?.state || ''}${vstr}`);
    }
  }
}

// Newest first, so the first review older than --since ends the walk.
async function cmdReviews(appId, since) {
  const records = [];
  let next = `/v1/apps/${appId}/customerReviews?sort=-createdDate&include=response&limit=200`;
  while (next) {
    const page = await api('GET', next);
    const batch = page.data.map(r => normalizeAscReview(r, page.included));
    const wanted = batch.filter(r => isSince(r, since));
    records.push(...wanted);
    next = wanted.length === batch.length ? page.links?.next : null;
  }
  L(OPTS.json ? JSON.stringify(records, null, 2) : formatReviews(records));
}

async function cmdScrub(appId) {
  const v = await pickVersion(appId);
  L(`Scrubbing ${v.attributes.versionString} for: ${termList().join(', ')}`);
  const hits = await scanListing(v.id);
  if (!hits.length) {
    L('clean ✓');
    return 0;
  }
  hits.forEach(h => L(`  ⚠ ${h.locale} ${h.field}: "${h.term}"`));
  L(`${hits.length} hit(s).`);
  return 1;
}

// ---- screenshots ----------------------------------------------------------

// ASC picks the slot from the pixel size, and the sizes are exact: an image one
// pixel off is rejected outright. These are the sizes the framing pipeline
// emits (scripts/store-screenshots.config.mjs `devices`). Note APP_IPHONE_67 is
// the current largest-iPhone slot and takes 1320x2868 as well as 1290x2796,
// which is why the live listing shows 1320x2868 images filed under _67.
//
// A version may carry only ONE Apple Watch display type. Creating a second set
// alongside an existing one fails with HTTP 409
// STATE_ERROR.MULTIPLE_APPLE_WATCH_SCREENSHOT_TYPES_NOT_ALLOWED_IN_VERSION, so
// upload exactly one watch size and let Apple scale it. Use the 368x448
// SERIES_4 shot: that is the slot ASC demands before it will accept a
// submission whose build embeds the watch app. The framing pipeline still
// emits all three sizes, so drop the 396 and 410 files from the upload folder
// rather than feeding the whole framed tree to `shots`.
const DISPLAY_TYPES = {
  '1320x2868': 'APP_IPHONE_67',
  '1290x2796': 'APP_IPHONE_67',
  '2064x2752': 'APP_IPAD_PRO_3GEN_129',
  '368x448': 'APP_WATCH_SERIES_4',
  '396x484': 'APP_WATCH_SERIES_7',
  '410x502': 'APP_WATCH_ULTRA',
};

/** Width/height straight out of the PNG IHDR chunk, so no image dependency. */
function pngSize(buf) {
  const isPng =
    buf.length > 24 &&
    buf.readUInt32BE(0) === 0x89504e47 &&
    buf.readUInt32BE(12) === 0x49484452;
  if (!isPng) throw new Error('not a PNG');
  return {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)};
}

/** Runs one of the `uploadOperations` ASC hands back with the reservation. */
async function runUploadOperation(op, buf) {
  const headers = {};
  for (const h of op.requestHeaders ?? []) headers[h.name] = h.value;
  const res = await fetch(op.url, {
    method: op.method,
    headers,
    body: buf.subarray(op.offset, op.offset + op.length),
  });
  if (!res.ok)
    throw new Error(
      `upload part failed: HTTP ${res.status} ${op.method} ${op.url}`,
    );
}

async function localizationFor(versionId, locale) {
  const locs = await api(
    'GET',
    `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations`,
  );
  const loc = locs.data.find(l => l.attributes.locale === locale);
  if (!loc)
    throw new Error(
      `locale ${locale} not on this version (have: ${locs.data
        .map(l => l.attributes.locale)
        .join(', ')})`,
    );
  return loc;
}

async function cmdShots(appId) {
  if (typeof OPTS.dir !== 'string')
    throw new Error('shots: --dir <folder of PNGs> is required');
  const dir = path.isAbsolute(OPTS.dir)
    ? OPTS.dir
    : path.join(process.cwd(), OPTS.dir);

  const files = fs
    .readdirSync(dir)
    .filter(f => f.toLowerCase().endsWith('.png'))
    .sort();
  if (!files.length) throw new Error(`no PNGs in ${dir}`);

  const v = await pickVersion(appId);
  L(`Version ${v.attributes.versionString}: ${versState(v)} id=${v.id}`);
  const loc = await localizationFor(v.id, OPTS.locale);
  L(`Locale ${OPTS.locale} localization=${loc.id}`);

  // Group the files by the slot their pixel size maps to; each slot is one set.
  const planned = new Map();
  for (const file of files) {
    const buf = fs.readFileSync(path.join(dir, file));
    const {width, height} = pngSize(buf);
    const type = DISPLAY_TYPES[`${width}x${height}`];
    if (!type)
      throw new Error(
        `${file} is ${width}x${height}, which is not an App Store size. ` +
          `Known: ${Object.keys(DISPLAY_TYPES).join(', ')}`,
      );
    if (!planned.has(type)) planned.set(type, []);
    planned.get(type).push({file, buf, width, height});
  }

  const sets = await api(
    'GET',
    `/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets`,
  );

  L('');
  for (const [type, entries] of planned) {
    const existing = sets.data.find(
      s => s.attributes.screenshotDisplayType === type,
    );
    const current = existing
      ? await api('GET', `/v1/appScreenshotSets/${existing.id}/appScreenshots`)
      : {data: []};
    L(
      `${type}: ${current.data.length} live, uploading ${entries.length}` +
        `${OPTS.replace ? ' (replacing)' : ' (appending)'}`,
    );
    entries.forEach((e, i) =>
      L(
        `   ${String(i + 1).padStart(2, '0')} ${e.file}  ${e.width}x${e.height}`,
      ),
    );
  }

  if (!OPTS.yes) {
    L('\nDRY RUN. Pass --yes to write to App Store Connect.');
    return;
  }

  for (const [type, entries] of planned) {
    let set = sets.data.find(s => s.attributes.screenshotDisplayType === type);
    if (!set) {
      L(`\nCreating ${type} set`);
      const created = await api('POST', '/v1/appScreenshotSets', {
        data: {
          type: 'appScreenshotSets',
          attributes: {screenshotDisplayType: type},
          relationships: {
            appStoreVersionLocalization: {
              data: {type: 'appStoreVersionLocalizations', id: loc.id},
            },
          },
        },
      });
      set = created.data;
    }

    if (OPTS.replace) {
      const current = await api(
        'GET',
        `/v1/appScreenshotSets/${set.id}/appScreenshots`,
      );
      for (const s of current.data) {
        await api('DELETE', `/v1/appScreenshots/${s.id}`);
        L(`  deleted ${s.attributes.fileName}`);
      }
    }

    const uploadedIds = [];
    for (const {file, buf} of entries) {
      const reserved = await api('POST', '/v1/appScreenshots', {
        data: {
          type: 'appScreenshots',
          attributes: {fileName: file, fileSize: buf.length},
          relationships: {
            appScreenshotSet: {data: {type: 'appScreenshotSets', id: set.id}},
          },
        },
      });
      const id = reserved.data.id;
      for (const op of reserved.data.attributes.uploadOperations ?? []) {
        await runUploadOperation(op, buf);
      }
      const checksum = crypto.createHash('md5').update(buf).digest('hex');
      await api('PATCH', `/v1/appScreenshots/${id}`, {
        data: {
          type: 'appScreenshots',
          id,
          attributes: {uploaded: true, sourceFileChecksum: checksum},
        },
      });
      uploadedIds.push(id);
      L(`  uploaded ${file}`);
    }

    // Store order follows this list, not upload order, so pin it explicitly.
    await api(
      'PATCH',
      `/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`,
      {
        data: uploadedIds.map(id => ({type: 'appScreenshots', id})),
      },
    );
    L(`  ${type} ordered (${uploadedIds.length})`);
  }

  L('\nDone. Apple processes each asset asynchronously; re-run `status` or');
  L('check ASC until every screenshot reports assetDeliveryState COMPLETE.');
}

async function cmdSubmit(appId) {
  const v = await pickVersion(appId);
  const st = versState(v);
  L(`Version ${v.attributes.versionString}: ${st} id=${v.id}`);

  const b = await fetchBuild(v.id);
  const build = b && b.attributes;
  L(
    `Build: ${build ? `${build.version} processing=${build.processingState}` : 'NONE'}`,
  );

  const problems = [];
  // DEVELOPER_REJECTED (a version pulled from review by us) is editable and
  // resubmittable, same as PREPARE_FOR_SUBMISSION.
  if (!EDITABLE_VERSION_STATES.includes(st))
    problems.push(`version state is ${st}, expected PREPARE_FOR_SUBMISSION`);
  if (!build) problems.push('no build attached');
  else if (build.processingState !== 'VALID')
    problems.push(`build processing=${build.processingState}`);

  const hits = await scanListing(v.id);
  if (hits.length) {
    L('Listing scrub:');
    hits.forEach(h => L(`  ⚠ ${h.locale} ${h.field}: "${h.term}"`));
    problems.push(`${hits.length} forbidden listing mention(s)`);
  } else {
    L('Listing scrub: clean ✓');
  }

  const groups = await api(
    'GET',
    `/v1/apps/${appId}/subscriptionGroups?limit=20`,
  );
  for (const g of groups.data) {
    const subs = await api(
      'GET',
      `/v1/subscriptionGroups/${g.id}/subscriptions?limit=50`,
    );
    for (const s of subs.data) {
      const inReview = [
        'WAITING_FOR_REVIEW',
        'IN_REVIEW',
        'PENDING_BINARY_APPROVAL',
      ].includes(s.attributes.state);
      L(
        `Subscription ${s.attributes.productId}: ${s.attributes.state}${inReview ? ' (⚠ in review)' : ' (parked)'}`,
      );
      if (inReview)
        problems.push(`subscription ${s.attributes.productId} is in review`);
    }
  }

  // Resolve --iaps product ids to their editable inAppPurchaseVersion ids.
  // IAPs join a review submission as inAppPurchaseVersion items (NOT the IAP
  // itself; posting an inAppPurchaseV2 relationship is a 409). Apple requires
  // the FIRST IAP to be submitted together with an app version.
  const iapItems = [];
  if (OPTS.iaps) {
    const wanted = String(OPTS.iaps)
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const all = await iapsByProductId(appId);
    for (const productId of wanted) {
      const iap = all.get(productId);
      if (!iap) {
        problems.push(`IAP ${productId} not found`);
        continue;
      }
      // Two state machines: the IAP's own state says whether metadata is
      // complete (READY_TO_SUBMIT vs MISSING_METADATA), while its version
      // resource has app-version-like states and no READY_TO_SUBMIT at all.
      // The attachable version is the editable one.
      if (iap.attributes.state !== 'READY_TO_SUBMIT') {
        L(`IAP ${productId}: ${iap.attributes.state}`);
        problems.push(
          `IAP ${productId} is ${iap.attributes.state}, expected READY_TO_SUBMIT`,
        );
        continue;
      }
      const vers = await api(
        'GET',
        `/v2/inAppPurchases/${iap.id}/versions?limit=10`,
      );
      const editableStates = [
        'PREPARE_FOR_SUBMISSION',
        'DEVELOPER_REJECTED',
        'REJECTED',
      ];
      const ready = vers.data.find(x =>
        editableStates.includes(x.attributes.state),
      );
      L(
        `IAP ${productId}: ${iap.attributes.state}${ready ? ` (version ${ready.attributes.state})` : ' (no editable version)'}`,
      );
      if (!ready) {
        problems.push(
          `IAP ${productId} has no editable version (states: ${vers.data.map(x => x.attributes.state).join(', ') || 'none'})`,
        );
        continue;
      }
      iapItems.push({productId, versionId: ready.id});
    }
  }

  L(
    `\nPlan: POST reviewSubmissions → POST reviewSubmissionItems(appStoreVersion${iapItems.length ? ` + ${iapItems.length} inAppPurchaseVersion` : ''}) → PATCH submitted=true`,
  );
  if (problems.length) {
    L(`\nBLOCKED:\n${problems.map(p => `  - ${p}`).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  if (!OPTS.yes) {
    L('\nDRY RUN. Pass --yes to submit (irreversible).');
    L('Reminder: confirm the App Privacy / ATT label manually in ASC first.');
    return;
  }

  L('\nSubmitting…');
  // ASC allows only one open (unsubmitted) submission per platform, and
  // leftovers from aborted attempts linger in READY_FOR_REVIEW. Reuse one if
  // present instead of failing on the POST.
  const existing = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${OPTS.platform}&filter[state]=READY_FOR_REVIEW&limit=5`,
  );
  let id;
  if (existing.data.length) {
    id = existing.data[0].id;
    L(`Reusing open submission ${id}`);
    const items = await api(
      'GET',
      `/v1/reviewSubmissions/${id}/items?limit=50`,
    );
    for (const it of items.data) {
      await api('DELETE', `/v1/reviewSubmissionItems/${it.id}`);
    }
  } else {
    const sub = await api('POST', '/v1/reviewSubmissions', {
      data: {
        type: 'reviewSubmissions',
        attributes: {platform: OPTS.platform},
        relationships: {app: {data: {type: 'apps', id: appId}}},
      },
    });
    id = sub.data.id;
  }
  await api('POST', '/v1/reviewSubmissionItems', {
    data: {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: {data: {type: 'reviewSubmissions', id}},
        appStoreVersion: {data: {type: 'appStoreVersions', id: v.id}},
      },
    },
  });
  for (const item of iapItems) {
    await api('POST', '/v1/reviewSubmissionItems', {
      data: {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: {data: {type: 'reviewSubmissions', id}},
          inAppPurchaseVersion: {
            data: {type: 'inAppPurchaseVersions', id: item.versionId},
          },
        },
      },
    });
    L(`  attached IAP ${item.productId}`);
  }
  const done = await api('PATCH', `/v1/reviewSubmissions/${id}`, {
    data: {type: 'reviewSubmissions', id, attributes: {submitted: true}},
  });
  L(`Submitted ✓  submission=${id}  state=${done.data.attributes.state}`);
}

// ---- submit-gate ----------------------------------------------------------

/**
 * Review submission states that make a new submission impossible. A leftover
 * READY_FOR_REVIEW one is deliberately NOT here: it was created and never
 * submitted, and `submit` reuses it rather than failing on the POST.
 */
const COLLIDING_SUBMISSION_STATES = [
  'WAITING_FOR_REVIEW',
  'IN_REVIEW',
  'UNRESOLVED_ISSUES',
];

/**
 * Version states the production lane may submit from: what deliver itself
 * treats as editable, minus WAITING_FOR_REVIEW (deliver lists that one too,
 * which is how it ends up re-editing a version Apple already has).
 */
const SUBMITTABLE_VERSION_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
];
/** Another version in one of these is still with Apple or not released yet. */
const IN_FLIGHT_VERSION_STATES = [
  'WAITING_FOR_REVIEW',
  'IN_REVIEW',
  'PENDING_DEVELOPER_RELEASE',
  'PENDING_APPLE_RELEASE',
];
const GATE_SUBMIT = 0;
const GATE_SKIP = 2;

/**
 * Read-only: may the production lane submit --version for review? Exit 0 to
 * submit, 2 to skip (with the reasons printed), 1 when ASC can't be read.
 */
async function cmdSubmitGate(appId) {
  if (!OPTS.version || OPTS.version === true)
    throw new Error('submit-gate needs --version <short version>, e.g. 1.0.0');
  const want = String(OPTS.version);
  const states = v => [
    ...new Set(
      [v.attributes.appVersionState, v.attributes.appStoreState].filter(
        Boolean,
      ),
    ),
  ];
  const reasons = [];

  const vs = await listVersions(appId);
  const target = vs.find(v => v.attributes.versionString === want);
  if (!target) {
    L(`Version ${want}: not on App Store Connect yet (deliver creates it)`);
  } else {
    const st = states(target);
    const b = await fetchBuild(target.id);
    const build = b?.attributes.version;
    L(
      `Version ${want}: ${st.join(' / ') || '?'}, build ${build ?? 'none attached'}`,
    );
    if (!st.length || !st.every(s => SUBMITTABLE_VERSION_STATES.includes(s)))
      reasons.push(
        `version ${want} is already ${st.join(' / ') || 'in an unknown state'}${build ? ` with build ${build}` : ''}`,
      );
  }

  for (const v of vs) {
    if (v === target) continue;
    const hit = states(v).find(s => IN_FLIGHT_VERSION_STATES.includes(s));
    if (hit)
      reasons.push(
        `version ${v.attributes.versionString} is ${hit}; release or withdraw it in App Store Connect before submitting ${want}`,
      );
  }

  // Any open submission blocks a new one, and cancelling it is the only way
  // through. That includes one carrying in-app purchases, which is how the
  // first tip-jar IAPs have to reach review.
  const subs = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${OPTS.platform}&filter[state]=${COLLIDING_SUBMISSION_STATES.join(',')}&limit=20`,
  );
  for (const rs of subs.data) {
    const items = await api(
      'GET',
      `/v1/reviewSubmissions/${rs.id}/items?include=appStoreVersion&limit=50`,
    );
    const versionStrings = (items.included || [])
      .filter(i => i.type === 'appStoreVersions')
      .map(i => i.attributes.versionString);
    const others = items.data.length - versionStrings.length;
    const what = [
      ...versionStrings.map(s => `version ${s}`),
      ...(others ? [`${others} other item(s), e.g. in-app purchases`] : []),
    ];
    reasons.push(
      `review submission ${rs.id} is ${rs.attributes.state} (${what.join(' + ') || 'no items'}); submitting would mean cancelling it`,
    );
  }

  if (!reasons.length) {
    L(`\nSUBMIT: nothing on App Store Connect is in the way of ${want}`);
    return GATE_SUBMIT;
  }
  L('\nSKIP:');
  reasons.forEach(r => L(`  - ${r}`));
  if (OPTS.build && OPTS.build !== true)
    L(`Build ${OPTS.build} stays in TestFlight, not submitted.`);
  return GATE_SKIP;
}

// ---- clone-listing --------------------------------------------------------

/**
 * The App Store Connect API does not expose the App Privacy questionnaire (the
 * data-collection "nutrition labels") at all: there is no appDataUsages
 * resource, and neither /v1/apps/{id}/appDataUsages nor
 * /v1/apps/{id}/appPrivacyDetails exists (both 404 with PATH_ERROR). Same for
 * pricing/availability territories in any usefully copyable form. Anything in
 * this list is reported as manual rather than attempted.
 */
const CLONE_MANUAL = [
  [
    'Screenshots & app previews',
    'not reimplemented here. Regenerate with `npm run frame-screenshots` and upload with\n' +
      '     `node scripts/asc.mjs shots --dir <folder> --locale <loc> --replace --yes`\n' +
      '     (one run per locale). See contributingGuides/SCREENSHOTS.md.\n' +
      '     The build embeds a watch app, so the APP_WATCH_SERIES_4 slot (368x448) is a\n' +
      '     submission prerequisite on the new record, not an optional extra.',
  ],
  [
    'App Privacy (nutrition labels)',
    'the API does not expose it: /v1/appDataUsages and appPrivacyDetails both 404.\n' +
      '     Re-answer it by hand in ASC > App Privacy, matching the old record question for question.',
  ],
  [
    'Pricing & availability',
    'not copied here. Replay the price schedule with\n' +
      '     `node scripts/asc.mjs clone-pricing --from <src> --to <dst> --yes`, which also\n' +
      '     reports availability. Pre-orders are not exposed by the API at all.',
  ],
  [
    'In-app purchases',
    'product ids cannot be reused across records. See section 5 of BUNDLE_ID_MIGRATION.md.',
  ],
  [
    'Build & TestFlight',
    'a build reaches a record by being uploaded against its bundle id; nothing to copy.\n' +
      '     A new record does start with no TestFlight groups, so the "Beta" group\n' +
      '     fastlane/Fastfile distributes to has to be recreated:\n' +
      '     `node scripts/asc.mjs clone-testflight --from <src> --to <dst> --groups Beta --yes`\n' +
      '     (add --with-testers to carry the testers, which emails them an invitation).',
  ],
];

/** Age rating fields the API accepts on an update. Anything else is derived. */
const AGE_RATING_FIELDS = [
  'advertising',
  'ageAssurance',
  'ageRatingOverride',
  'ageRatingOverrideV2',
  'alcoholTobaccoOrDrugUseOrReferences',
  'contests',
  'developerAgeRatingInfoUrl',
  'gambling',
  'gamblingSimulated',
  'gunsOrOtherWeapons',
  'healthOrWellnessTopics',
  'horrorOrFearThemes',
  'kidsAgeBand',
  'koreaAgeRatingOverride',
  'lootBox',
  'matureOrSuggestiveThemes',
  'medicalOrTreatmentInformation',
  'messagingAndChat',
  'parentalControls',
  'profanityOrCrudeHumor',
  'sexualContentGraphicAndNudity',
  'sexualContentOrNudity',
  'socialMedia',
  'socialMediaAgeRestricted',
  'unrestrictedWebAccess',
  'userGeneratedContent',
  'violenceCartoonOrFantasy',
  'violenceRealistic',
  'violenceRealisticProlongedGraphicOrSadistic',
];
/**
 * Age rating fields where null is a real answer rather than an unanswered
 * question: kidsAgeBand only applies to Kids Category apps, the info URL is
 * optional, and the overrides default to NONE.
 */
const AGE_RATING_OPTIONAL = new Set([
  'ageRatingOverride',
  'ageRatingOverrideV2',
  'developerAgeRatingInfoUrl',
  'kidsAgeBand',
  'koreaAgeRatingOverride',
]);

/**
 * The app name is deliberately absent: App Store names are unique per account,
 * so writing the source's name onto the destination is rejected for as long as
 * the source holds it. Copying it is a manual decision, reported not attempted.
 */
const APP_INFO_LOC_FIELDS = [
  'subtitle',
  'privacyPolicyUrl',
  'privacyPolicyText',
  'privacyChoicesUrl',
];
const VERSION_LOC_FIELDS = [
  'description',
  'keywords',
  'promotionalText',
  'whatsNew',
  'marketingUrl',
  'supportUrl',
];
const REVIEW_DETAIL_FIELDS = [
  'contactFirstName',
  'contactLastName',
  'contactPhone',
  'contactEmail',
  'demoAccountName',
  'demoAccountPassword',
  'demoAccountRequired',
  'notes',
];
const CATEGORY_RELS = [
  'primaryCategory',
  'primarySubcategoryOne',
  'primarySubcategoryTwo',
  'secondaryCategory',
  'secondarySubcategoryOne',
  'secondarySubcategoryTwo',
];
/** Credentials are copied but never echoed. */
const CLONE_SECRET_FIELDS = new Set(['demoAccountPassword']);

/** One-line, quote-safe preview of a listing value for the plan output. */
function preview(field, v) {
  if (v === null || v === undefined) return '(unset)';
  if (CLONE_SECRET_FIELDS.has(field)) return '(set, hidden)';
  if (typeof v !== 'string') return String(v);
  if (!v) return '(empty)';
  const flat = v.replace(/\s+/g, ' ').trim();
  return `"${flat.length > 58 ? `${flat.slice(0, 58)}…` : flat}"`;
}

/** Fields whose source value is worth writing and differs from the target. */
function diffAttrs(fields, src, dst) {
  const out = {};
  for (const f of fields) {
    const from = src?.[f];
    if (from === null || from === undefined) continue;
    if (dst && dst[f] === from) continue;
    out[f] = from;
  }
  return out;
}

/**
 * ASC rejects the whole request when a single attribute collides, so one bad
 * field takes every unrelated field in the same call down with it: an app info
 * localization carries the privacy policy URL, which is itself required for
 * submission, alongside fields that can be refused. Retry once without the
 * attribute the error points at, and report which field was dropped.
 */
async function writeSalvaging(attrs, send) {
  try {
    await send(attrs);
    return null;
  } catch (e) {
    const field = e.message.match(
      /"pointer"\s*:\s*"\/data\/attributes\/(\w+)"/,
    )?.[1];
    const rest = {...attrs};
    delete rest[field];
    if (!field || !(field in attrs) || !Object.keys(rest).length) throw e;
    await send(rest);
    return field;
  }
}

/** The related resource itself (id + attributes), or null if unset. */
async function related(type, id, rel) {
  const r = await api('GET', `/v1/${type}/${id}/${rel}`).catch(() => null);
  return r?.data ?? null;
}
const relId = async (type, id, rel) =>
  (await related(type, id, rel))?.id ?? null;

/**
 * clone-listing's own version picker. The SOURCE record's version is usually
 * past PREPARE_FOR_SUBMISSION (it is the live/submitted listing we want to
 * copy), so pickVersion's editable-only rule does not apply. Default to the
 * newest version by creation date.
 */
async function pickAnyVersion(appId, want, label) {
  const vs = await listVersions(appId);
  if (!vs.length) throw new Error(`${label}: no ${OPTS.platform} versions`);
  if (want) {
    const v = vs.find(x => x.attributes.versionString === want);
    if (!v)
      throw new Error(
        `${label}: version ${want} not found (have: ${vs.map(x => x.attributes.versionString).join(', ')})`,
      );
    return v;
  }
  return [...vs].sort((a, b) =>
    String(b.attributes.createdDate).localeCompare(
      String(a.attributes.createdDate),
    ),
  )[0];
}

async function cmdCloneListing() {
  if (typeof OPTS.from !== 'string' || typeof OPTS.to !== 'string')
    throw new Error(
      'clone-listing requires --from <source app id> and --to <destination app id>',
    );
  if (OPTS.from === OPTS.to)
    throw new Error('clone-listing: --from and --to are the same record');
  const [srcId, dstId] = [OPTS.from, OPTS.to];

  const [srcApp, dstApp] = await Promise.all([
    api('GET', `/v1/apps/${srcId}`),
    api('GET', `/v1/apps/${dstId}`),
  ]);
  L(
    `FROM: ${srcApp.data.attributes.name} (${srcApp.data.attributes.bundleId}) id=${srcId}`,
  );
  L(
    `TO:   ${dstApp.data.attributes.name} (${dstApp.data.attributes.bundleId}) id=${dstId}`,
  );

  const [srcInfos, dstInfos] = await Promise.all([
    api('GET', `/v1/apps/${srcId}/appInfos?limit=10`),
    api('GET', `/v1/apps/${dstId}/appInfos?limit=10`),
  ]);
  const srcInfo = srcInfos.data[0];
  // The editable appInfo is the one still in PREPARE_FOR_SUBMISSION; a record
  // mid-review carries a second, frozen one.
  const dstInfo =
    dstInfos.data.find(
      i =>
        (i.attributes.state || i.attributes.appStoreState) ===
        'PREPARE_FOR_SUBMISSION',
    ) || dstInfos.data[0];
  if (!srcInfo || !dstInfo) throw new Error('appInfo missing on one record');

  const srcVer = await pickAnyVersion(srcId, OPTS.fromVersion, 'source');
  const dstVer = await pickAnyVersion(dstId, OPTS.toVersion, 'destination');
  L(
    `\nVERSION: ${srcVer.attributes.versionString} [${versState(srcVer)}] -> ` +
      `${dstVer.attributes.versionString} [${versState(dstVer)}]`,
  );
  const dstState = versState(dstVer);
  if (!EDITABLE_VERSION_STATES.includes(dstState))
    L(
      `  ⚠ destination version is ${dstState}; writes will likely be rejected`,
    );

  const steps = [];
  const failures = [];
  const skipped = [];
  const add = (section, label, run) => steps.push({section, label, run});

  // ---- app-level: contentRightsDeclaration
  const srcRights = srcApp.data.attributes.contentRightsDeclaration;
  const dstRights = dstApp.data.attributes.contentRightsDeclaration;
  if (srcRights && srcRights !== dstRights)
    add(
      'App',
      `contentRightsDeclaration ${dstRights ?? '(unset)'} -> ${srcRights}`,
      () =>
        api('PATCH', `/v1/apps/${dstId}`, {
          data: {
            type: 'apps',
            id: dstId,
            attributes: {contentRightsDeclaration: srcRights},
          },
        }),
    );

  // ---- app info: categories
  const cats = {};
  for (const rel of CATEGORY_RELS) {
    const [from, to] = await Promise.all([
      relId('appInfos', srcInfo.id, rel),
      relId('appInfos', dstInfo.id, rel),
    ]);
    if (from && from !== to) cats[rel] = {from, to};
  }
  if (Object.keys(cats).length)
    add(
      'App info',
      `categories: ${Object.entries(cats)
        .map(([k, v]) => `${k} ${v.to ?? '(unset)'} -> ${v.from}`)
        .join(', ')}`,
      () =>
        api('PATCH', `/v1/appInfos/${dstInfo.id}`, {
          data: {
            type: 'appInfos',
            id: dstInfo.id,
            relationships: Object.fromEntries(
              Object.entries(cats).map(([rel, v]) => [
                rel,
                {data: {type: 'appCategories', id: v.from}},
              ]),
            ),
          },
        }),
    );

  // ---- age rating declaration
  // ageRatingDeclarations is UPDATE-only: GET_INSTANCE is a 403, so the
  // attributes have to come off the appInfo relationship, not the resource.
  const [srcArd, dstArd] = await Promise.all([
    related('appInfos', srcInfo.id, 'ageRatingDeclaration'),
    related('appInfos', dstInfo.id, 'ageRatingDeclaration'),
  ]);
  const dstArdId = dstArd?.id ?? null;
  const ardAttrs = diffAttrs(
    AGE_RATING_FIELDS,
    srcArd?.attributes,
    dstArd?.attributes,
  );
  // Questions Apple has added since the source record last answered them: null
  // on both sides, so there is nothing to copy and a human must answer them.
  const ardUnanswered = AGE_RATING_FIELDS.filter(
    f =>
      !AGE_RATING_OPTIONAL.has(f) &&
      srcArd?.attributes?.[f] === null &&
      dstArd?.attributes?.[f] === null,
  );
  if (dstArdId && Object.keys(ardAttrs).length)
    add(
      'Age rating',
      `${Object.keys(ardAttrs).length} field(s): ${Object.entries(ardAttrs)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ')}`,
      () =>
        api('PATCH', `/v1/ageRatingDeclarations/${dstArdId}`, {
          data: {
            type: 'ageRatingDeclarations',
            id: dstArdId,
            attributes: ardAttrs,
          },
        }),
    );

  // ---- app info localizations (subtitle, privacy policy; never the name)
  const [srcInfoLocs, dstInfoLocs] = await Promise.all([
    api('GET', `/v1/appInfos/${srcInfo.id}/appInfoLocalizations?limit=50`),
    api('GET', `/v1/appInfos/${dstInfo.id}/appInfoLocalizations?limit=50`),
  ]);
  // A new locale cannot be created without a name, so it gets the destination's
  // own name rather than the source's, which the destination may not take.
  const dstName =
    dstInfoLocs.data.find(l => l.attributes.name)?.attributes.name ||
    dstApp.data.attributes.name;
  for (const loc of srcInfoLocs.data) {
    const {locale} = loc.attributes;
    const existing = dstInfoLocs.data.find(l => l.attributes.locale === locale);
    const attrs = diffAttrs(
      APP_INFO_LOC_FIELDS,
      loc.attributes,
      existing?.attributes,
    );
    if (!Object.keys(attrs).length) continue;
    const body = Object.entries(attrs)
      .map(([k, v]) => `${k}=${preview(k, v)}`)
      .join(', ');
    if (existing)
      add('App info localization', `${locale} update: ${body}`, () =>
        writeSalvaging(attrs, a =>
          api('PATCH', `/v1/appInfoLocalizations/${existing.id}`, {
            data: {
              type: 'appInfoLocalizations',
              id: existing.id,
              attributes: a,
            },
          }),
        ),
      );
    else
      add(
        'App info localization',
        `${locale} CREATE: ${body}, name=${preview('name', dstName)} (the destination's own)`,
        () =>
          writeSalvaging({...attrs, name: dstName}, a =>
            api('POST', '/v1/appInfoLocalizations', {
              data: {
                type: 'appInfoLocalizations',
                attributes: {...a, locale},
                relationships: {
                  appInfo: {data: {type: 'appInfos', id: dstInfo.id}},
                },
              },
            }),
          ),
      );
  }

  // ---- version settings that gate a submission but live on the version itself
  const verAttrs = diffAttrs(
    ['copyright', 'releaseType'],
    srcVer.attributes,
    dstVer.attributes,
  );
  if (Object.keys(verAttrs).length)
    add(
      'Version',
      Object.entries(verAttrs)
        .map(
          ([k, v]) =>
            `${k} ${preview(k, dstVer.attributes[k])} -> ${preview(k, v)}`,
        )
        .join(', '),
      () =>
        api('PATCH', `/v1/appStoreVersions/${dstVer.id}`, {
          data: {
            type: 'appStoreVersions',
            id: dstVer.id,
            attributes: verAttrs,
          },
        }),
    );

  // ---- version localizations (description, keywords, promo, what's new, URLs)
  const [srcVerLocs, dstVerLocs] = await Promise.all([
    api(
      'GET',
      `/v1/appStoreVersions/${srcVer.id}/appStoreVersionLocalizations?limit=50`,
    ),
    api(
      'GET',
      `/v1/appStoreVersions/${dstVer.id}/appStoreVersionLocalizations?limit=50`,
    ),
  ]);
  for (const loc of srcVerLocs.data) {
    const {locale} = loc.attributes;
    const existing = dstVerLocs.data.find(l => l.attributes.locale === locale);
    const attrs = diffAttrs(
      VERSION_LOC_FIELDS,
      loc.attributes,
      existing?.attributes,
    );
    if (!Object.keys(attrs).length) continue;
    const body = Object.entries(attrs)
      .map(([k, v]) => `${k}=${preview(k, v)}`)
      .join(', ');
    if (existing)
      add('Version localization', `${locale} update: ${body}`, () =>
        api('PATCH', `/v1/appStoreVersionLocalizations/${existing.id}`, {
          data: {
            type: 'appStoreVersionLocalizations',
            id: existing.id,
            attributes: attrs,
          },
        }),
      );
    else
      add('Version localization', `${locale} CREATE: ${body}`, () =>
        api('POST', '/v1/appStoreVersionLocalizations', {
          data: {
            type: 'appStoreVersionLocalizations',
            attributes: {...attrs, locale},
            relationships: {
              appStoreVersion: {
                data: {type: 'appStoreVersions', id: dstVer.id},
              },
            },
          },
        }),
      );
  }

  // ---- review detail (notes, demo account, contact)
  const [srcDetail, dstDetail] = await Promise.all([
    api('GET', `/v1/appStoreVersions/${srcVer.id}/appStoreReviewDetail`).catch(
      () => null,
    ),
    api('GET', `/v1/appStoreVersions/${dstVer.id}/appStoreReviewDetail`).catch(
      () => null,
    ),
  ]);
  const srcDetailAttrs = srcDetail?.data?.attributes;
  const dstDetailId = dstDetail?.data?.id ?? null;
  const detailAttrs = diffAttrs(
    REVIEW_DETAIL_FIELDS,
    srcDetailAttrs,
    dstDetail?.data?.attributes,
  );
  if (Object.keys(detailAttrs).length) {
    const body = Object.entries(detailAttrs)
      .map(([k, v]) => `${k}=${preview(k, v)}`)
      .join(', ');
    if (dstDetailId)
      add('Review detail', `update: ${body}`, () =>
        api('PATCH', `/v1/appStoreReviewDetails/${dstDetailId}`, {
          data: {
            type: 'appStoreReviewDetails',
            id: dstDetailId,
            attributes: detailAttrs,
          },
        }),
      );
    else
      add('Review detail', `CREATE: ${body}`, () =>
        api('POST', '/v1/appStoreReviewDetails', {
          data: {
            type: 'appStoreReviewDetails',
            attributes: detailAttrs,
            relationships: {
              appStoreVersion: {
                data: {type: 'appStoreVersions', id: dstVer.id},
              },
            },
          },
        }),
      );
  }

  // ---- plan
  L('\nCOPY PLAN:');
  if (!steps.length) L('  (nothing to copy: the destination already matches)');
  let section = null;
  for (const s of steps) {
    if (s.section !== section) {
      L(`  ${s.section}:`);
      section = s.section;
    }
    L(`    - ${s.label}`);
  }

  if (OPTS.yes) {
    L('\nAPPLYING…');
    for (const s of steps) {
      try {
        const dropped = await s.run();
        if (dropped) skipped.push({step: s, field: dropped});
        L(
          `  ${dropped ? '~' : '✓'} ${s.section}: ${s.label.split(':')[0]}` +
            `${dropped ? ` (everything except ${dropped}, which ASC rejected)` : ''}`,
        );
      } catch (e) {
        failures.push({step: s, message: e.message});
        L(`  ✗ ${s.section}: ${s.label.split(':')[0]}`);
      }
    }
  }

  // ---- report
  L('\nNOT COPIED (do these by hand):');
  for (const [what, why] of CLONE_MANUAL) L(`  - ${what}: ${why}`);
  if (ardUnanswered.length)
    L(
      `  - Age rating questions unanswered on BOTH records: ${ardUnanswered.join(', ')}.\n` +
        '     Apple added these after the source record was last rated, so there is nothing\n' +
        '     to copy. They are writable over the API: answer them with\n' +
        `     \`node scripts/asc.mjs age-rating --app-id ${dstId} --set ${ardUnanswered
          .map(f => `${f}=<value>`)
          .join(',')} --yes\`.`,
    );
  const srcInfoState =
    srcInfo.attributes.state || srcInfo.attributes.appStoreState || 'unknown';
  L(
    '  - App name: never copied. App Store names are unique per account, so the\n' +
      `     destination cannot take "${srcApp.data.attributes.name}" while the source holds it, and the\n` +
      `     source's appInfo is ${srcInfoState}${srcInfoState === 'PREPARE_FOR_SUBMISSION' ? '' : ' (not editable, so the name cannot be freed there)'}.\n` +
      `     The destination reads "${dstApp.data.attributes.name}". Settle the name in ASC as its own step.\n` +
      '     See section 4 of BUNDLE_ID_MIGRATION.md.',
  );
  L(
    `  - Version string: the destination is on ${dstVer.attributes.versionString}. Reconcile it with\n` +
      `     \`node scripts/asc.mjs rename --app-id ${dstId} --to <version> --yes\`.`,
  );

  // Each of these blocks a submission on its own and fails late and unhelpfully
  // in ASC, so say it loudly. Which of them is actually missing is read off the
  // records on every run: the portal is edited by hand, and a field that was
  // null earlier in the day can be populated by the time you look again. Never
  // encode a snapshot of what a fresh record lacks.
  L('\nSUBMISSION BLOCKERS (live state as of this run):');
  const willCopy = sec => steps.some(s => s.section === sec);
  const blockerLine = (name, ok, planned, detail, partial) => {
    const fixed = OPTS.yes ? 'FIXED' : 'WILL BE FIXED by --yes';
    // `partial` outranks `ok`: a field that is set but still has unanswered
    // questions behind it must never report as OK.
    let state = 'BLOCKED';
    if (ok && !partial) state = 'OK';
    else if (ok && partial) state = 'PARTIAL: copied, finish the rest by hand';
    else if (planned && partial)
      state = `PARTIAL: ${fixed}, then finish by hand`;
    else if (planned) state = fixed;
    L(`  [${state}] ${name}${detail ? ` (${detail})` : ''}`);
    return (ok || planned) && !partial;
  };
  const okRights = blockerLine(
    'contentRightsDeclaration',
    Boolean(dstRights),
    Boolean(srcRights) && srcRights !== dstRights,
    srcRights ? `source: ${srcRights}` : 'unset on the source record too',
  );
  // A record that has never been rated has every question null, so one
  // answered content question is the tell that the declaration exists at all.
  const dstRated =
    dstArd?.attributes?.alcoholTobaccoOrDrugUseOrReferences !== null &&
    dstArd?.attributes?.alcoholTobaccoOrDrugUseOrReferences !== undefined;
  const okRating = blockerLine(
    'age rating declaration',
    dstRated,
    Boolean(dstArdId) && Object.keys(ardAttrs).length > 0,
    ardUnanswered.length
      ? `${ardUnanswered.join(', ')} unanswered on both records`
      : '',
    ardUnanswered.length > 0,
  );
  const demoRequired = srcDetailAttrs?.demoAccountRequired === true;
  const demoPresent = Boolean(
    dstDetail?.data?.attributes?.demoAccountName &&
      dstDetail?.data?.attributes?.demoAccountPassword,
  );
  const demoCopied =
    demoRequired &&
    Boolean(srcDetailAttrs?.demoAccountName) &&
    willCopy('Review detail');
  const okDemo = blockerLine(
    'review detail + demo account',
    demoPresent || !demoRequired,
    demoCopied,
    demoRequired ? 'the source sets demoAccountRequired=true' : '',
  );

  if (skipped.length) {
    L('\nPARTIALLY COPIED:');
    for (const sk of skipped)
      L(
        `  ~ ${sk.step.section}: ${sk.step.label.split(':')[0]} went through ` +
          `without ${sk.field}. Set ${sk.field} by hand once the conflict is cleared.`,
      );
  }

  if (failures.length) {
    L('\nFAILED:');
    for (const f of failures) {
      L(`  ✗ ${f.step.section}: ${f.step.label}`);
      L(`     ${f.message.split('\n')[0]}`);
      if (/name.*(taken|unique|use)/i.test(f.message))
        L('     Hint: free the app name on the source record first.');
    }
    process.exitCode = 1;
  }

  if (!OPTS.yes) {
    L('\nDRY RUN. Pass --yes to write to App Store Connect.');
    return;
  }
  if (!okRights || !okRating || !okDemo)
    L('\n⚠ At least one submission blocker is still unresolved (see above).');
}

// ---- age rating -----------------------------------------------------------

/**
 * The declaration is reachable only through the appInfo: GET_INSTANCE on
 * /v1/ageRatingDeclarations/{id} is a 403, so both the id and the attributes
 * have to come off /v1/appInfos/{id}/ageRatingDeclaration.
 */
async function ageRatingFor(appId) {
  const infos = await api('GET', `/v1/apps/${appId}/appInfos?limit=10`);
  const info =
    infos.data.find(
      i =>
        (i.attributes.state || i.attributes.appStoreState) ===
        'PREPARE_FOR_SUBMISSION',
    ) || infos.data[0];
  if (!info) throw new Error(`No appInfo on app ${appId}`);
  const ard = await related('appInfos', info.id, 'ageRatingDeclaration');
  if (!ard) throw new Error(`No ageRatingDeclaration on appInfo ${info.id}`);
  return ard;
}

/** The declaration's required questions that carry no answer yet. */
const unansweredAgeRating = attrs =>
  AGE_RATING_FIELDS.filter(
    f =>
      !AGE_RATING_OPTIONAL.has(f) &&
      (attrs?.[f] === null || attrs?.[f] === undefined),
  );

/**
 * `--set` values arrive as strings, but the declaration mixes types: the
 * content questions are enums, while socialMedia and socialMediaAgeRestricted
 * are BOOLEAN (the API's own ENTITY_ERROR.ATTRIBUTE.TYPE says so). Coerce the
 * three JSON literals and pass everything else through as the string it is; a
 * wrong type comes back as ASC's own error naming the field.
 */
function parseAgeRatingSet() {
  const out = {};
  for (const pair of flagAll('set')
    .flatMap(v => String(v).split(','))
    .map(s => s.trim())
    .filter(Boolean)) {
    const eq = pair.indexOf('=');
    if (eq === -1)
      throw new Error(`--set expects field=value pairs, got "${pair}"`);
    const field = pair.slice(0, eq).trim();
    if (!AGE_RATING_FIELDS.includes(field))
      throw new Error(
        `--set: "${field}" is not an age rating field.\nKnown fields: ${AGE_RATING_FIELDS.join(', ')}`,
      );
    const raw = pair.slice(eq + 1).trim();
    let value = raw;
    if (raw === 'true') value = true;
    else if (raw === 'false') value = false;
    else if (raw === 'null') value = null;
    out[field] = value;
  }
  return out;
}

async function cmdAgeRating(appId) {
  const app = await api('GET', `/v1/apps/${appId}`);
  L(
    `APP: ${app.data.attributes.name} (${app.data.attributes.bundleId}) id=${appId}`,
  );
  const ard = await ageRatingFor(appId);
  const attrs = ard.attributes || {};
  const unanswered = unansweredAgeRating(attrs);

  L(`\nDECLARATION ${ard.id}`);
  for (const f of AGE_RATING_FIELDS) {
    const v = attrs[f];
    const unset = v === null || v === undefined;
    // '·' = unanswered but optional, '⚠' = unanswered and blocks submission.
    let mark = ' ';
    if (unset) mark = AGE_RATING_OPTIONAL.has(f) ? '·' : '⚠';
    L(`  ${mark} ${f} = ${unset ? '(unanswered)' : v}`);
  }

  const set = parseAgeRatingSet();
  if (!Object.keys(set).length) {
    if (!unanswered.length) {
      L('\nEvery required question is answered ✓');
      return;
    }
    L(
      `\nUNANSWERED, blocks submission: ${unanswered.join(', ')}\n` +
        '  Answer them with --set (dry run first, then --yes):\n' +
        `  node scripts/asc.mjs age-rating --app-id ${appId} --set ${unanswered
          .map(f => `${f}=<value>`)
          .join(',')}`,
    );
    process.exitCode = 1;
    return;
  }

  L('\nPLAN:');
  for (const [f, v] of Object.entries(set)) {
    const before = attrs[f];
    const unset = before === null || before === undefined;
    L(`  ${f}: ${unset ? '(unanswered)' : before} -> ${v}`);
  }
  if (!OPTS.yes) {
    L(`\nPlan: PATCH ageRatingDeclarations/${ard.id}`);
    L('\nDRY RUN. Pass --yes to write to App Store Connect.');
    return;
  }

  await api('PATCH', `/v1/ageRatingDeclarations/${ard.id}`, {
    data: {type: 'ageRatingDeclarations', id: ard.id, attributes: set},
  });
  // Read back rather than trusting the write: ASC derives some answers from
  // others, so what lands is not always what was sent.
  const after = await ageRatingFor(appId);
  L('\nWritten ✓');
  for (const f of Object.keys(set)) L(`  ${f} = ${after.attributes[f]}`);
  const left = unansweredAgeRating(after.attributes);
  if (left.length) {
    L(`\n⚠ Still unanswered: ${left.join(', ')}`);
    process.exitCode = 1;
  }
}

// ---- clone-pricing --------------------------------------------------------

/** GET that yields null instead of throwing when the resource is absent. */
const optional = p => api('GET', p).catch(() => null);

/** Both --from and --to, for the commands that address two records. */
function clonePair(command) {
  if (typeof OPTS.from !== 'string' || typeof OPTS.to !== 'string')
    throw new Error(
      `${command} requires --from <source app id> and --to <destination app id>`,
    );
  if (OPTS.from === OPTS.to)
    throw new Error(`${command}: --from and --to are the same record`);
  return [OPTS.from, OPTS.to];
}

async function describePair(srcId, dstId) {
  const [srcApp, dstApp] = await Promise.all([
    api('GET', `/v1/apps/${srcId}`),
    api('GET', `/v1/apps/${dstId}`),
  ]);
  L(
    `FROM: ${srcApp.data.attributes.name} (${srcApp.data.attributes.bundleId}) id=${srcId}`,
  );
  L(
    `TO:   ${dstApp.data.attributes.name} (${dstApp.data.attributes.bundleId}) id=${dstId}`,
  );
  return [srcApp.data, dstApp.data];
}

/**
 * A price schedule's id IS the app id. The manual prices are the ones a human
 * set; the automatic ones are Apple's derived per-territory equalizations and
 * are recreated by Apple from the base territory, so only the manual ones are
 * worth copying.
 */
async function readManualPrices(appId) {
  const r = await optional(
    `/v1/appPriceSchedules/${appId}/manualPrices?include=appPricePoint,territory&limit=50`,
  );
  if (!r) return null; // no schedule at all: the price has never been set
  const inc = {};
  (r.included || []).forEach(i => (inc[`${i.type}:${i.id}`] = i));
  return r.data.map(d => {
    const pp = d.relationships?.appPricePoint?.data;
    return {
      territory: d.relationships?.territory?.data?.id ?? null,
      customerPrice: pp
        ? inc[`appPricePoints:${pp.id}`]?.attributes?.customerPrice ?? null
        : null,
      startDate: d.attributes?.startDate ?? null,
      endDate: d.attributes?.endDate ?? null,
    };
  });
}

/** Every price point for one territory on one app, paged. */
async function pricePointsFor(appId, territory) {
  const out = [];
  let url = `/v1/apps/${appId}/appPricePoints?filter[territory]=${encodeURIComponent(territory)}&limit=200`;
  while (url) {
    const page = await api('GET', url);
    out.push(...page.data);
    url = page.links?.next?.replace(BASE, '') ?? null;
  }
  return out;
}

/**
 * Territory availability, or null when the record has none. An app whose
 * availability was never explicitly edited has NO appAvailabilityV2 resource
 * (the endpoint 404s) and is sold everywhere by default, which is a different
 * state from an explicit list that happens to cover every territory.
 */
async function readAvailability(appId) {
  const av = await optional(`/v1/apps/${appId}/appAvailabilityV2`);
  if (!av) return null;
  const page = await api(
    'GET',
    `/v2/appAvailabilities/${av.data.id}/territoryAvailabilities?limit=200&include=territory`,
  );
  return {
    id: av.data.id,
    availableInNewTerritories: av.data.attributes?.availableInNewTerritories,
    territories: page.data
      .filter(t => t.attributes.available)
      .map(t => t.relationships.territory.data.id),
  };
}

async function cmdClonePricing() {
  const [srcId, dstId] = clonePair('clone-pricing');
  await describePair(srcId, dstId);

  const [srcBase, dstBase] = await Promise.all([
    optional(`/v1/appPriceSchedules/${srcId}/baseTerritory`),
    optional(`/v1/appPriceSchedules/${dstId}/baseTerritory`),
  ]);
  const [srcPrices, dstPrices] = await Promise.all([
    readManualPrices(srcId),
    readManualPrices(dstId),
  ]);
  const baseTerritory = srcBase?.data?.id ?? null;

  L('\nPRICE SCHEDULE:');
  L(
    `  source: base=${baseTerritory ?? '(none)'} manual=${
      srcPrices?.length
        ? srcPrices.map(p => `${p.territory} ${p.customerPrice}`).join(', ')
        : '(none)'
    }`,
  );
  L(
    `  dest:   base=${dstBase?.data?.id ?? '(none)'} manual=${
      dstPrices?.length
        ? dstPrices.map(p => `${p.territory} ${p.customerPrice}`).join(', ')
        : '(none: price never set)'
    }`,
  );

  const steps = [];
  if (!srcPrices?.length) {
    L('\n  Nothing to copy: the source record carries no manual price.');
  } else if (dstPrices?.length) {
    L(
      '\n  Nothing to copy: the destination already carries a manual price.\n' +
        '  A price schedule is replaced, never merged, so this command refuses rather\n' +
        '  than overwriting a price somebody set on purpose. Change it in ASC.',
    );
  } else {
    // Price point ids are per-app (they encode the app id), so the source's
    // cannot be reused: each price is re-resolved to the DESTINATION's own
    // price point for the same territory and the same customer price.
    const resolved = [];
    for (const price of srcPrices) {
      if (!price.territory || price.customerPrice === null)
        throw new Error(
          `source manual price is missing a territory or price: ${JSON.stringify(price)}`,
        );
      const points = await pricePointsFor(dstId, price.territory);
      const want = Number(price.customerPrice);
      const match = points.find(
        p => Number(p.attributes.customerPrice) === want,
      );
      if (!match) {
        const nearest = [
          ...new Set(points.map(p => Number(p.attributes.customerPrice))),
        ]
          .sort((a, b) => Math.abs(a - want) - Math.abs(b - want))
          .slice(0, 8)
          .sort((a, b) => a - b);
        throw new Error(
          `no ${price.territory} price point for ${want} on app ${dstId}; ` +
            `nearest: ${nearest.join(', ')}`,
        );
      }
      resolved.push({price, pointId: match.id});
    }
    steps.push({
      label: `create price schedule: base=${baseTerritory}, ${resolved
        .map(r => `${r.price.territory} ${r.price.customerPrice}`)
        .join(', ')}`,
      run: () =>
        api('POST', '/v1/appPriceSchedules', {
          data: {
            type: 'appPriceSchedules',
            relationships: {
              app: {data: {type: 'apps', id: dstId}},
              baseTerritory: {
                data: {type: 'territories', id: baseTerritory},
              },
              // '${priceN}' is an ASC local-id placeholder binding the schedule
              // to the included appPrices resources, not an interpolation. The
              // API rejects any other id format for inline creation.
              manualPrices: {
                data: resolved.map((r, i) => ({
                  type: 'appPrices',
                  id: `\${price${i + 1}}`,
                })),
              },
            },
          },
          included: resolved.map((r, i) => ({
            type: 'appPrices',
            id: `\${price${i + 1}}`,
            attributes: {
              startDate: r.price.startDate,
              endDate: r.price.endDate,
            },
            relationships: {
              appPricePoint: {
                data: {type: 'appPricePoints', id: r.pointId},
              },
            },
          })),
        }),
    });
  }

  // Availability is reported, never written: replaying it would mean POSTing a
  // territory list this migration has never had a live example of, and both
  // records here have none. Reading it is what tells you whether that is true.
  const [srcAvail, dstAvail] = await Promise.all([
    readAvailability(srcId),
    readAvailability(dstId),
  ]);
  L('\nTERRITORY AVAILABILITY:');
  const describeAvail = a =>
    a
      ? `${a.territories.length} territories, availableInNewTerritories=${a.availableInNewTerritories}`
      : 'not explicitly set (sold in every territory by default)';
  L(`  source: ${describeAvail(srcAvail)}`);
  L(`  dest:   ${describeAvail(dstAvail)}`);
  if (!srcAvail && !dstAvail)
    L('  Nothing to copy: both records are on the same default.');
  else if (srcAvail)
    L(
      '  The source has an explicit territory list. This command does not write\n' +
        '  availability: set it in ASC > Pricing and Availability > Availability to match\n' +
        `  the ${srcAvail.territories.length} territories above.`,
    );

  L('\nPRE-ORDERS: not exposed by the API (no appPreOrders resource, and the');
  L('  app has no preOrder relationship). Set them in ASC if you want them.');

  if (!steps.length) return;
  L('\nPLAN:');
  steps.forEach(s => L(`  - ${s.label}`));
  if (!OPTS.yes) {
    L('\nDRY RUN. Pass --yes to write to App Store Connect.');
    return;
  }
  L('\nAPPLYING…');
  for (const s of steps) {
    await s.run();
    L(`  ✓ ${s.label}`);
  }
}

// ---- distribute -----------------------------------------------------------
// A build reaches testers only by belonging to a beta group. Without one App
// Store Connect reports it READY_FOR_BETA_TESTING and refuses tester invites
// with NO_INSTALLABLE_BUILDS, so the deploy looks green and nobody can install.
// pilot's own `groups:` is not a substitute: it switches upload_to_testflight
// to external-testing semantics even when distribute_external is false, which
// then fails on a missing Beta App Description.
async function cmdDistribute(appId) {
  const names = (OPTS.groups || '')
    .split(',')
    .map(n => n.trim())
    .filter(Boolean);
  if (!names.length)
    throw new Error('distribute needs --groups <name>[,<name>...]');

  const app = await api('GET', `/v1/apps/${appId}`);
  L(
    `APP: ${app.data.attributes.name} (${app.data.attributes.bundleId}) id=${appId}`,
  );

  // A named build is looked up by version: the app's build list is one page of
  // 200 in no promised order, so a long-lived app can have the one asked for
  // past it.
  let build;
  if (OPTS.build) {
    build = await findBuild(appId, OPTS.build);
    if (!build) throw new Error(`no build ${OPTS.build} on this app`);
  } else {
    const builds = await api('GET', `/v1/apps/${appId}/builds?limit=200`);
    const all = builds.data || [];
    if (!all.length) throw new Error('no builds on this app');
    build = all.sort(
      (a, b) =>
        new Date(b.attributes.uploadedDate) -
        new Date(a.attributes.uploadedDate),
    )[0];
  }
  L(
    `BUILD: ${build.attributes.version} id=${build.id} processing=${build.attributes.processingState}`,
  );

  const groups = await api('GET', `/v1/apps/${appId}/betaGroups?limit=200`);
  const plan = [];
  for (const name of names) {
    const g = (groups.data || []).find(d => d.attributes.name === name);
    if (!g) throw new Error(`no beta group named "${name}" on this app`);
    const has = await api('GET', `/v1/betaGroups/${g.id}/builds?limit=200`);
    const already = (has.data || []).some(b => b.id === build.id);
    plan.push({group: g, already});
    L(`  ${name}: ${already ? 'already has this build (skip)' : 'ADD'}`);
  }

  const todo = plan.filter(p => !p.already);
  if (!todo.length) {
    L('\nNothing to do; the build is already in every named group ✓');
    return;
  }
  if (!OPTS.yes) {
    L('\nDRY RUN. Pass --yes to assign the build.');
    return;
  }
  const deadline = assignDeadline();
  for (const {group} of todo) {
    await assignBuildToGroup(group, build, deadline);
    L(`Assigned ${build.attributes.version} to "${group.attributes.name}" ✓`);
  }
}

// ---- build-status ---------------------------------------------------------
// Read-only: is this CFBundleVersion on App Store Connect, and has it finished
// processing?
//
// The fastlane `ios beta` lane asks after an upload altool reported as failed,
// to tell a binary that never landed from one that landed and lost the
// connection on the way back. Apple rejects the retry of the latter with 90189
// (Redundant Binary Upload), which proves the delivery worked, but the error
// text alone cannot be trusted for that: the same wording reads like a
// version-numbering mistake. Asking the API settles it.
//
// --wait then polls until the build leaves PROCESSING. That is the wait pilot
// performs itself after a clean upload and skips when it raises, and the
// deploy's next job needs it: App Store Connect refuses the beta-group
// assignment of a still-processing build with 422 "Build is not in an
// internally testable state".
const BUILD_POLL_INTERVAL_MS = 30_000;
const DEFAULT_BUILD_TIMEOUT_S = 900;
// A build takes a while to become visible after its upload ("It might take a
// few minutes until it's visible online"), so --wait tolerates an absence.
// Two minutes was too short: 1.0.3.8 was still missing 3m45s after altool
// delivered it, the deploy failed, and the build turned up VALID later. Past
// ten minutes, a build that is still nowhere is not a slow one: 90189 came back
// for a build string Apple holds from some earlier upload, or from nothing at
// all. Fail there rather than spending the whole --timeout on it, because the
// deploy job's own clock is already most of the way through an iOS archive.
const BUILD_APPEARANCE_GRACE_MS = 600_000;
const sleep = ms =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

// A build App Store Connect has only just listed as VALID can still be unknown
// to the beta-group endpoint: the POST answers 404 "There is no resource of
// type 'builds'" for the very id the build list returned. On 1.0.3-20 that
// cleared within seconds. From 1.0.4-30 (2026-12-17) every staging deploy has
// outlasted the five minutes this used to allow, 1.0.4-36 by over an hour, so
// how long to wait is the caller's call (--timeout). The deploy runs this in a
// job of its own with a long one; the 300s default suits a run by hand.
const ASSIGN_RETRY_STATUSES = /^HTTP (404|422) /;
const DEFAULT_ASSIGN_TIMEOUT_S = 300;
// Past the first few minutes a wait is a long one; poll it less often.
const ASSIGN_SLOW_POLL_AFTER_MS = 300_000;
const ASSIGN_SLOW_POLL_INTERVAL_MS = 60_000;

function assignDeadline() {
  const timeoutS = Number(OPTS.timeout) || DEFAULT_ASSIGN_TIMEOUT_S;
  return Date.now() + timeoutS * 1000;
}

// TestFlight's own word on the build, logged while the group refuses it. Not
// waited on: whether it moves in step with the 404 is not known yet, and these
// lines are how to find out.
async function betaBuildState(build) {
  try {
    const r = await api('GET', `/v1/builds/${build.id}/buildBetaDetail`);
    return r.data?.attributes?.internalBuildState || '?';
  } catch {
    return '?';
  }
}

async function assignBuildToGroup(group, build, deadline) {
  const startedAt = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      await api('POST', `/v1/betaGroups/${group.id}/relationships/builds`, {
        data: [{type: 'builds', id: build.id}],
      });
      if (attempt > 1)
        L(
          `  ${group.attributes.name}: accepted after ${Math.round((Date.now() - startedAt) / 1000)}s`,
        );
      return;
    } catch (e) {
      const message = String(e?.message ?? e);
      if (!ASSIGN_RETRY_STATUSES.test(message)) throw e;
      const waitedMs = Date.now() - startedAt;
      const interval =
        waitedMs < ASSIGN_SLOW_POLL_AFTER_MS
          ? BUILD_POLL_INTERVAL_MS
          : ASSIGN_SLOW_POLL_INTERVAL_MS;
      const state = await betaBuildState(build);
      if (Date.now() + interval >= deadline) {
        L(
          `  ${group.attributes.name}: still refused after ${Math.round(waitedMs / 1000)}s ` +
            `(${attempt} tries, internalBuildState=${state}). The build is on App Store ` +
            `Connect; run this again later, or add it to the group in TestFlight.`,
        );
        throw e;
      }
      L(
        `  ${group.attributes.name}: ${message.split('\n')[0]}; ` +
          `internalBuildState=${state}; not assignable yet, retrying in ${interval / 1000}s ` +
          `(try ${attempt}, ${Math.round(waitedMs / 1000)}s so far)`,
      );
      await sleep(interval);
    }
  }
}

async function findBuild(appId, version) {
  const res = await api(
    'GET',
    `/v1/builds?filter[app]=${encodeURIComponent(appId)}` +
      `&filter[version]=${encodeURIComponent(version)}&limit=200`,
  );
  return (res.data || []).find(b => b.attributes.version === version) || null;
}

async function cmdBuildStatus(appId) {
  const version = typeof OPTS.build === 'string' ? OPTS.build.trim() : '';
  if (!version)
    throw new Error(
      'build-status needs --build <CFBundleVersion>, e.g. 1.0.1.20',
    );

  const timeoutS = Number(OPTS.timeout) || DEFAULT_BUILD_TIMEOUT_S;
  const startedAt = Date.now();
  const deadline = startedAt + timeoutS * 1000;

  for (;;) {
    const attrs = (await findBuild(appId, version))?.attributes;
    L(
      `BUILD ${version}: ${
        attrs
          ? `processing=${attrs.processingState} expired=${attrs.expired === true}`
          : 'not on App Store Connect'
      }`,
    );

    if (attrs?.expired === true) {
      L(`Build ${version} has expired; it cannot be distributed.`);
      return 1;
    }
    if (attrs?.processingState === 'VALID') {
      L(`Build ${version} is on App Store Connect and ready ✓`);
      return 0;
    }
    // INVALID / FAILED: the binary was delivered, and Apple then threw it out.
    // Waiting cannot turn that around.
    if (attrs && attrs.processingState !== 'PROCESSING') {
      L(`Build ${version} finished processing as ${attrs.processingState}.`);
      return 1;
    }
    if (!OPTS.wait) {
      L(
        attrs
          ? `Build ${version} is still processing; pass --wait to wait it out.`
          : `No build ${version} on this app.`,
      );
      return 1;
    }
    const waitedMs = Date.now() - startedAt;
    if (!attrs && waitedMs >= BUILD_APPEARANCE_GRACE_MS) {
      L(
        `Build ${version} never appeared on App Store Connect (${Math.round(waitedMs / 1000)}s).`,
      );
      return 1;
    }
    if (Date.now() + BUILD_POLL_INTERVAL_MS >= deadline) {
      L(
        `Gave up after ${timeoutS}s; build ${version} is ${
          attrs ? 'still processing' : 'still not on App Store Connect'
        }.`,
      );
      return 1;
    }
    await sleep(BUILD_POLL_INTERVAL_MS);
  }
}

// ---- clone-testflight -----------------------------------------------------

/**
 * The two platform-availability flags are PATCH-only: ASC rejects a create
 * carrying either with ENTITY_ERROR.ATTRIBUTE.NOT_ALLOWED, so they are set in a
 * second call once the group exists.
 */
const BETA_GROUP_PATCH_ONLY = [
  'iosBuildsAvailableForAppleSiliconMac',
  'iosBuildsAvailableForAppleVision',
];

/**
 * Attributes ASC accepts when creating a beta group. Which ones apply depends
 * on the kind of group: hasAccessToAllBuilds is an internal-group setting, the
 * public link fields are external-only, and sending the wrong one takes the
 * whole request down.
 */
function betaGroupAttrs(src) {
  const a = src.attributes;
  const out = {
    name: a.name,
    feedbackEnabled: a.feedbackEnabled ?? true,
    isInternalGroup: Boolean(a.isInternalGroup),
  };
  if (a.isInternalGroup)
    out.hasAccessToAllBuilds = Boolean(a.hasAccessToAllBuilds);
  else {
    out.publicLinkEnabled = Boolean(a.publicLinkEnabled);
    if (a.publicLinkEnabled) {
      out.publicLinkLimitEnabled = Boolean(a.publicLinkLimitEnabled);
      if (a.publicLinkLimitEnabled && a.publicLinkLimit)
        out.publicLinkLimit = a.publicLinkLimit;
    }
  }
  return out;
}

/** Every beta tester in one group, paged. */
async function groupTesters(groupId) {
  const out = [];
  let url = `/v1/betaGroups/${groupId}/betaTesters?limit=200`;
  while (url) {
    const page = await api('GET', url);
    out.push(...page.data);
    url = page.links?.next?.replace(BASE, '') ?? null;
  }
  return out;
}

async function cmdCloneTestflight() {
  const [srcId, dstId] = clonePair('clone-testflight');
  await describePair(srcId, dstId);

  const [srcGroups, dstGroups] = await Promise.all([
    api('GET', `/v1/apps/${srcId}/betaGroups?limit=200`),
    api('GET', `/v1/apps/${dstId}/betaGroups?limit=200`),
  ]);
  const wanted = OPTS.groups
    ? String(OPTS.groups)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : null;
  if (wanted) {
    const have = srcGroups.data.map(g => g.attributes.name);
    const missing = wanted.filter(n => !have.includes(n));
    if (missing.length)
      throw new Error(
        `--groups: no such group on the source record: ${missing.join(', ')} (have: ${have.join(', ')})`,
      );
  }

  const byName = new Map(dstGroups.data.map(g => [g.attributes.name, g]));
  const selected = srcGroups.data.filter(
    g => !wanted || wanted.includes(g.attributes.name),
  );

  L('\nBETA GROUPS:');
  const steps = [];
  for (const g of selected) {
    const {name} = g.attributes;
    const kind = g.attributes.isInternalGroup ? 'internal' : 'external';
    const existing = byName.get(name);
    const testers = OPTS.withTesters ? await groupTesters(g.id) : null;
    const testerNote = testers ? `, ${testers.length} tester(s)` : '';
    if (existing) {
      L(`  = "${name}" (${kind}) already exists on the destination`);
    } else {
      L(`  + "${name}" (${kind}) CREATE${testerNote}`);
      steps.push({
        label: `create group "${name}" (${kind})`,
        run: async () => {
          const created = await api('POST', '/v1/betaGroups', {
            data: {
              type: 'betaGroups',
              attributes: betaGroupAttrs(g),
              relationships: {app: {data: {type: 'apps', id: dstId}}},
            },
          });
          // The create-forbidden flags, only where the new group does not
          // already agree with the source.
          const patch = {};
          for (const f of BETA_GROUP_PATCH_ONLY) {
            const want = Boolean(g.attributes[f]);
            if (Boolean(created.data.attributes?.[f]) !== want) patch[f] = want;
          }
          if (Object.keys(patch).length)
            await api('PATCH', `/v1/betaGroups/${created.data.id}`, {
              data: {
                type: 'betaGroups',
                id: created.data.id,
                attributes: patch,
              },
            });
          return created.data.id;
        },
        name,
      });
    }
    if (!OPTS.withTesters) continue;
    const targetId = existing?.id ?? null;
    const already = targetId
      ? new Set((await groupTesters(targetId)).map(t => t.id))
      : new Set();
    const toAdd = testers.filter(t => !already.has(t.id));
    if (!toAdd.length) {
      if (existing)
        L(`      testers: all ${testers.length} already in the group`);
      continue;
    }
    L(
      `      testers: add ${toAdd.length}${kind === 'external' ? ' (EMAILS each one an invitation)' : ''}`,
    );
    steps.push({
      label: `add ${toAdd.length} tester(s) to "${name}"`,
      // Resolved at apply time: for a group created earlier in this same run
      // the id does not exist yet when the plan is built.
      run: async ctx => {
        const id = targetId ?? ctx.created.get(name);
        if (!id) throw new Error(`no destination group id for "${name}"`);
        // Chunked: the relationship endpoint takes a batch, not one call each.
        for (let i = 0; i < toAdd.length; i += 100)
          await api('POST', `/v1/betaGroups/${id}/relationships/betaTesters`, {
            data: toAdd
              .slice(i, i + 100)
              .map(t => ({type: 'betaTesters', id: t.id})),
          });
      },
    });
  }

  if (!selected.length) L('  (no groups on the source record)');
  if (!steps.length) {
    L('\nNothing to do: the destination already has these groups.');
    return;
  }

  L('\nPLAN:');
  steps.forEach(s => L(`  - ${s.label}`));
  if (OPTS.withTesters)
    L(
      '\n⚠ Adding a tester to an EXTERNAL group emails them a TestFlight invitation.\n' +
        '  Testers are account-level, so this grants them the destination app; it does\n' +
        '  not move them off the source record.',
    );
  if (!OPTS.yes) {
    L('\nDRY RUN. Pass --yes to write to App Store Connect.');
    return;
  }

  L('\nAPPLYING…');
  const ctx = {created: new Map()};
  for (const s of steps) {
    const id = await s.run(ctx);
    if (s.name && id) ctx.created.set(s.name, id);
    L(`  ✓ ${s.label}`);
  }
  L(
    '\nThe first EXTERNAL build on a new record still has to clear Beta App Review;\n' +
      'the fastlane beta_app_review_info block already supplies what it needs.',
  );
}

async function cmdRename(appId) {
  if (!OPTS.to) throw new Error('rename requires --to <new version string>');
  const v = await pickVersion(appId);
  const app = await api('GET', `/v1/apps/${appId}`);
  L(
    `APP: ${app.data.attributes.name} (${app.data.attributes.bundleId}) id=${appId}`,
  );
  L(
    `Renaming ${v.attributes.versionString} (${versState(v)}) id=${v.id} -> ${OPTS.to}`,
  );
  if (!OPTS.yes) {
    L(`\nPlan: PATCH appStoreVersions/${v.id} versionString=${OPTS.to}`);
    L('\nDRY RUN. Pass --yes to write to App Store Connect.');
    return;
  }
  const done = await api('PATCH', `/v1/appStoreVersions/${v.id}`, {
    data: {
      type: 'appStoreVersions',
      id: v.id,
      attributes: {versionString: OPTS.to},
    },
  });
  L(
    `Renamed ✓  ${done.data.attributes.versionString} state=${versState(done.data)}`,
  );
}

// ---- preflight ------------------------------------------------------------

/**
 * Screenshot slots App Store Connect refuses a submission without.
 *
 * APP_IPHONE_67 is the baseline iPhone slot (it takes 1320x2868 as well as
 * 1290x2796). APP_WATCH_SERIES_4 (368x448) is required because all three
 * schemes embed `Kiroku Watch App.app`, and that is the slot ASC names when it
 * refuses the iOS submission. iPad is deliberately absent: the listing has
 * never carried an iPad set and the framing pipeline emits none.
 */
const REQUIRED_DISPLAY_TYPES = ['APP_IPHONE_67', 'APP_WATCH_SERIES_4'];

/**
 * Age rating answers that only become required once another answer makes them
 * apply. Apple's questionnaire hides `socialMediaAgeRestricted` until the app
 * declares social media features, so a null there is an answer while
 * `socialMedia` is false, and a blocker once it is true. `socialMedia` itself
 * is unconditional and was found unanswered on both Kiroku records.
 *
 * ASC enforces the same dependency on write, which is where the exact rule
 * came from (both 409s on one PATCH):
 *   SOCIAL_MEDIA_REQUIRES_USER_GENERATED_CONTENT
 *     'socialMedia' can only be true when 'userGeneratedContent' is true.
 *   SOCIAL_MEDIA_AGE_RESTRICTED_REQUIRES_AGE_ASSURANCE_AND_SOCIAL_MEDIA
 *     'socialMediaAgeRestricted' can only be true when both 'ageAssurance'
 *     and 'socialMedia' are true.
 * So Apple treats social media as a subset of user-generated content. Kiroku
 * answers false to both of those (friends share structured logged sessions,
 * not authored content, and the app does no age verification), which makes
 * socialMedia=false the only answer the API will accept here.
 */
const AGE_RATING_CONDITIONAL = {
  socialMediaAgeRestricted: a => a.socialMedia === true,
};

const IOS_INFO_PLIST = path.join(ROOT, 'ios', 'kiroku', 'Info.plist');
const CONST_TS = path.join(ROOT, 'src', 'CONST.ts');

/** A `<key>k</key><string|true|false/>` value out of the iOS Info.plist. */
function plistValue(key) {
  const xml = fs.readFileSync(IOS_INFO_PLIST, 'utf8');
  const m = xml.match(
    new RegExp(
      `<key>${key}</key>\\s*(?:<string>([^<]*)</string>|<(true|false)/>)`,
    ),
  );
  if (!m) return null;
  return m[1] !== undefined ? m[1].trim() : m[2];
}

/**
 * The tip-jar product ids the binary asks StoreKit for. Read out of CONST.ts
 * rather than restated here: that array is what the app compiles in, StoreKit
 * silently omits any id App Store Connect does not carry, and the ids are
 * burn-once, so the record has to match the binary exactly.
 */
function tipProductIds() {
  const src = fs.readFileSync(CONST_TS, 'utf8');
  const block = src.match(/PRODUCT_IDS:\s*\[([^\]]*)\]/);
  const ids = block ? [...block[1].matchAll(/'([^']+)'/g)].map(m => m[1]) : [];
  if (!ids.length)
    throw new Error(`CONST.TIPS.PRODUCT_IDS not readable from ${CONST_TS}`);
  return ids;
}

/**
 * preflight's own version picker. `pickVersion` throws when the target is
 * ambiguous, which would take the whole report down with it; preflight would
 * rather report a bad version as a failed check. Prefers --version, then the
 * version this repo builds, then the lone editable one, then the newest.
 */
function pickPreflightVersion(versions, wanted) {
  if (OPTS.version)
    return (
      versions.find(v => v.attributes.versionString === OPTS.version) ?? null
    );
  const byPlist = versions.find(v => v.attributes.versionString === wanted);
  if (byPlist) return byPlist;
  const editable = versions.filter(v =>
    EDITABLE_VERSION_STATES.includes(versState(v)),
  );
  if (editable.length === 1) return editable[0];
  return (
    [...versions].sort((a, b) =>
      String(b.attributes.createdDate).localeCompare(
        String(a.attributes.createdDate),
      ),
    )[0] ?? null
  );
}

/** Screenshot sets on one version localization, keyed by display type. */
async function screenshotSets(localizationId) {
  const sets = await api(
    'GET',
    `/v1/appStoreVersionLocalizations/${localizationId}/appScreenshotSets?limit=50`,
  );
  const out = new Map();
  for (const set of sets.data) {
    const shots = await api(
      'GET',
      `/v1/appScreenshotSets/${set.id}/appScreenshots?limit=50`,
    );
    out.set(set.attributes.screenshotDisplayType, shots.data);
  }
  return out;
}

/**
 * Every precondition for a first submission of this record, as one pass/fail
 * report. Read-only: it issues nothing but GETs, so it is safe to run at any
 * point and usable as a gate (exit 1 on any failure).
 */
async function cmdPreflight(appId) {
  const app = await api('GET', `/v1/apps/${appId}`);
  const appAttrs = app.data.attributes;
  L(`PREFLIGHT: ${appAttrs.name} (${appAttrs.bundleId}) id=${appId}`);

  const rows = [];
  const check = (name, ok, ...details) => {
    rows.push({name, ok: Boolean(ok), details: details.flat().filter(Boolean)});
    return Boolean(ok);
  };
  const report = () => {
    L('');
    for (const r of rows) {
      L(`  [${r.ok ? 'PASS' : 'FAIL'}] ${r.name}`);
      for (const d of r.details) L(`         ${d}`);
    }
    L('');
    L('Not checked here (the API does not expose them):');
    L(
      '  - App Privacy nutrition labels: /v1/appDataUsages and appPrivacyDetails both 404.',
    );
    L('  - Pricing and availability: set in ASC > Pricing and Availability.');
    L(
      '  - RevenueCat dashboard: see section 5 of contributingGuides/BUNDLE_ID_MIGRATION.md.',
    );
    const failed = rows.filter(r => !r.ok).length;
    L(`\n${rows.length - failed}/${rows.length} checks passed.`);
    if (!failed) {
      L('Ready to submit.');
      return 0;
    }
    L(`BLOCKED by ${failed} check(s):`);
    for (const r of rows.filter(x => !x.ok)) L(`  - ${r.name}`);
    return 1;
  };

  // ---- version --------------------------------------------------------
  const wanted = plistValue('CFBundleShortVersionString');
  const versions = await listVersions(appId);
  const version = pickPreflightVersion(versions, wanted);
  const state = version ? versState(version) : null;
  const known = versions.map(v => v.attributes.versionString).join(', ');
  let versionDetail = `no ${OPTS.platform} version on this record`;
  if (version)
    versionDetail = `${version.attributes.versionString} [${state}] id=${version.id}`;
  else if (OPTS.version)
    versionDetail = `version ${OPTS.version} not found (have: ${known || 'none'})`;
  check(
    'version exists and is editable',
    version && EDITABLE_VERSION_STATES.includes(state),
    versionDetail,
    version && !EDITABLE_VERSION_STATES.includes(state)
      ? `expected ${EDITABLE_VERSION_STATES.join(' or ')}`
      : null,
  );
  if (!version) return report();

  const asc = version.attributes.versionString;
  check(
    'versionString matches ios/kiroku/Info.plist',
    asc === wanted,
    `Info.plist CFBundleShortVersionString=${wanted}, App Store Connect=${asc}`,
    asc === wanted
      ? null
      : `reconcile with: node scripts/asc.mjs rename --app-id ${appId} --to ${wanted} --yes`,
  );

  // ---- build ----------------------------------------------------------
  const build = await fetchBuild(version.id);
  const b = build?.attributes;
  check(
    'build attached, VALID and not expired',
    b && b.processingState === 'VALID' && b.expired !== true,
    b
      ? `${b.version} uploaded=${b.uploadedDate ?? '?'} processing=${b.processingState} expired=${b.expired}`
      : `no build attached to ${asc}`,
    b
      ? null
      : `upload a build built against ${appAttrs.bundleId} and attach it`,
  );

  // Export compliance rides on the build, so it cannot be answered before one
  // exists. Info.plist's ITSAppUsesNonExemptEncryption is what answers it
  // automatically at upload time.
  const plistEncryption = plistValue('ITSAppUsesNonExemptEncryption');
  check(
    'export compliance answered (usesNonExemptEncryption)',
    b &&
      b.usesNonExemptEncryption !== null &&
      b.usesNonExemptEncryption !== undefined,
    b
      ? `build usesNonExemptEncryption=${b.usesNonExemptEncryption}`
      : 'no build attached, so there is nothing to answer it on',
    `ios/kiroku/Info.plist ITSAppUsesNonExemptEncryption=${plistEncryption ?? '(unset)'}, which answers this at upload`,
  );

  // ---- app-level declarations -----------------------------------------
  check(
    'contentRightsDeclaration set',
    Boolean(appAttrs.contentRightsDeclaration),
    appAttrs.contentRightsDeclaration ??
      'unset (ASC > App Information > Content Rights)',
  );

  const infos = await api('GET', `/v1/apps/${appId}/appInfos?limit=10`);
  const info =
    infos.data.find(
      i =>
        (i.attributes.state || i.attributes.appStoreState) ===
        'PREPARE_FOR_SUBMISSION',
    ) || infos.data[0];
  const ard = info
    ? await related('appInfos', info.id, 'ageRatingDeclaration')
    : null;
  const ardAttrs = ard?.attributes ?? {};
  // Unanswered means null on a question that applies. Apple keeps adding
  // questions to an existing declaration, so a record rated years ago can go
  // incomplete without anyone touching it: socialMedia is exactly that case.
  const unanswered = AGE_RATING_FIELDS.filter(f => {
    if (AGE_RATING_OPTIONAL.has(f)) return false;
    const applies = AGE_RATING_CONDITIONAL[f];
    if (applies && !applies(ardAttrs)) return false;
    return ardAttrs[f] === null || ardAttrs[f] === undefined;
  });
  check(
    'age rating declaration complete',
    ard && !unanswered.length,
    ard ? null : 'no age rating declaration on the editable appInfo',
    unanswered.length ? `unanswered: ${unanswered.join(', ')}` : null,
    unanswered.length
      ? 'answer them in ASC > App Information > Age Rating (the API will not derive them)'
      : `appStoreAgeRating=${info?.attributes?.appStoreAgeRating ?? '?'}`,
    ardAttrs.socialMedia === false
      ? 'socialMedia=false, so socialMediaAgeRestricted does not apply'
      : null,
  );

  // ---- review detail ---------------------------------------------------
  const detail = await api(
    'GET',
    `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`,
  ).catch(() => null);
  const d = detail?.data?.attributes;
  const demoRequired = d?.demoAccountRequired === true;
  const demoPresent = Boolean(d?.demoAccountName && d?.demoAccountPassword);
  const contactMissing = [
    'contactFirstName',
    'contactLastName',
    'contactEmail',
    'contactPhone',
  ].filter(f => !d?.[f]);
  check(
    'review detail present, with a demo account when required',
    d && !contactMissing.length && (!demoRequired || demoPresent),
    d ? null : 'no appStoreReviewDetail on this version',
    contactMissing.length
      ? `missing contact fields: ${contactMissing.join(', ')}`
      : null,
    d
      ? `demoAccountRequired=${d.demoAccountRequired}, demo account ${demoPresent ? 'set' : 'NOT set'}, notes ${d.notes ? `${d.notes.length} chars` : 'empty'}`
      : null,
  );

  // ---- screenshots -----------------------------------------------------
  const locs = await api(
    'GET',
    `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`,
  );
  const primary = appAttrs.primaryLocale;
  const primaryLoc = locs.data.find(l => l.attributes.locale === primary);
  const sets = primaryLoc ? await screenshotSets(primaryLoc.id) : new Map();
  const shotDetails = [];
  let shotsOk = Boolean(primaryLoc);
  for (const type of REQUIRED_DISPLAY_TYPES) {
    const shots = sets.get(type) ?? [];
    const complete = shots.filter(
      s => s.attributes.assetDeliveryState?.state === 'COMPLETE',
    );
    if (!complete.length) shotsOk = false;
    shotDetails.push(
      `${type}: ${complete.length} complete of ${shots.length}${complete.length ? '' : ' (MISSING)'}`,
    );
  }
  const extra = [...sets.keys()].filter(
    t => !REQUIRED_DISPLAY_TYPES.includes(t),
  );
  const otherLocales = locs.data
    .map(l => l.attributes.locale)
    .filter(l => l !== primary);
  check(
    `screenshots for every required display type (${primary})`,
    shotsOk,
    primaryLoc ? null : `no ${primary} localization on this version`,
    shotDetails,
    extra.length ? `also present (not required): ${extra.join(', ')}` : null,
    shotsOk
      ? null
      : 'upload with: node scripts/asc.mjs shots --dir <folder> --locale ' +
          `${primary} --replace --yes  (see contributingGuides/SCREENSHOTS.md)`,
    otherLocales.length
      ? `${otherLocales.join(', ')} fall back to the ${primary} screenshots unless given their own`
      : null,
  );

  // ---- tip products ----------------------------------------------------
  const wantedIds = tipProductIds();
  const iaps = await iapsByProductId(appId);
  const iapDetails = [];
  let iapsOk = true;
  for (const productId of wantedIds) {
    const iap = iaps.get(productId);
    if (!iap) {
      iapsOk = false;
      iapDetails.push(`${productId}: NOT CREATED`);
      continue;
    }
    const shot = await api(
      'GET',
      `/v2/inAppPurchases/${iap.id}/appStoreReviewScreenshot`,
    ).catch(() => null);
    const shotState = shot?.data?.attributes?.assetDeliveryState?.state;
    const ok =
      iap.attributes.state === 'READY_TO_SUBMIT' && shotState === 'COMPLETE';
    if (!ok) iapsOk = false;
    iapDetails.push(
      `${productId}: ${iap.attributes.state}, review screenshot ${shotState ?? 'NOT SET'}`,
    );
  }
  check(
    'tip products exist, READY_TO_SUBMIT, with review screenshots',
    iapsOk,
    iapDetails,
    iapsOk
      ? null
      : 'fix with: node scripts/asc-tips.mjs setup / screenshot <png> (see contributingGuides/TIP_JAR.md)',
    iapsOk
      ? null
      : 'they must ride the app version: node scripts/asc.mjs submit --iaps ' +
          `${wantedIds.join(',')} --yes`,
  );

  // ---- open review submissions -----------------------------------------
  const subs = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${OPTS.platform}&limit=20`,
  );
  const colliding = subs.data.filter(s =>
    COLLIDING_SUBMISSION_STATES.includes(s.attributes.state),
  );
  const stray = subs.data.filter(
    s => s.attributes.state === 'READY_FOR_REVIEW',
  );
  check(
    'no open review submission in the way',
    !colliding.length,
    colliding.map(
      s =>
        `${s.id} state=${s.attributes.state} submitted=${s.attributes.submittedDate ?? '-'}`,
    ),
    colliding.length
      ? 'App Store Connect allows one open submission per platform; withdraw it first'
      : null,
    stray.length
      ? `${stray.length} unsubmitted READY_FOR_REVIEW submission(s) present; \`submit\` reuses and clears them`
      : null,
  );

  // ---- listing text ----------------------------------------------------
  const hits = await scanListing(version.id);
  check(
    'listing text free of forbidden terms',
    !hits.length,
    `terms: ${termList().join(', ')}`,
    hits.map(h => `${h.locale} ${h.field}: "${h.term}"`),
  );

  return report();
}

// ---- main -----------------------------------------------------------------
(async () => {
  if (OPTS.help || !cmd) return usage();
  // A bad date should fail before the key is read or anything is fetched.
  const since = cmd === 'reviews' ? parseSince(OPTS.since) : null;
  const k = JSON.parse(fs.readFileSync(OPTS.keyPath, 'utf8'));
  if (!k.key_id || !k.issuer_id || !k.key)
    throw new Error(`Key JSON missing key_id/issuer_id/key: ${OPTS.keyPath}`);
  useKey(k);

  // The clone-* commands address two records explicitly, so they skip the
  // bundle-id -> app-id lookup every other command starts from.
  if (cmd === 'clone-listing') return cmdCloneListing();
  if (cmd === 'clone-pricing') return cmdClonePricing();
  if (cmd === 'clone-testflight') return cmdCloneTestflight();

  const appId = await resolveAppId();

  if (cmd === 'status') return cmdStatus(appId);
  if (cmd === 'reviews') return cmdReviews(appId, since);
  if (cmd === 'preflight') {
    process.exitCode = await cmdPreflight(appId);
    return;
  }
  if (cmd === 'scrub') {
    process.exitCode = await cmdScrub(appId);
    return;
  }
  if (cmd === 'shots') return cmdShots(appId);
  if (cmd === 'submit') return cmdSubmit(appId);
  if (cmd === 'submit-gate') {
    process.exitCode = await cmdSubmitGate(appId);
    return;
  }
  if (cmd === 'rename') return cmdRename(appId);
  if (cmd === 'age-rating') return cmdAgeRating(appId);
  if (cmd === 'distribute') return cmdDistribute(appId);
  if (cmd === 'build-status') {
    process.exitCode = await cmdBuildStatus(appId);
    return;
  }
  usage();
  process.exitCode = 1;
})().catch(e => {
  console.error('ERROR', e.message);
  process.exit(1);
});
