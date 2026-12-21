import type {BrowserContext, Response} from '@playwright/test';

/**
 * A per-worker, in-memory cache for the web app's long-lived static assets.
 *
 * Why it exists: every test gets a fresh browser context with an empty HTTP
 * cache, so each page boot downloads the whole app again (vendor and main
 * bundles, fonts, lazy chunks and, in the Statistics tests, a 7 MB
 * canvaskit.wasm). One canary run pulls about 90 MB from Firebase Hosting,
 * which is the dev project's only billed line. This cache keeps those
 * responses in memory for the life of the worker and serves them to every
 * later context, so each asset crosses the network about once per worker.
 *
 * What is cached: a response is stored only when it is a same-origin 200 GET
 * whose `cache-control` says `max-age` of at least one day and not
 * `no-cache`/`no-store`. That is exactly what firebase.json marks as
 * long-lived: content-hashed bundles, images and fonts (immutable), `/fonts/*`
 * (30 days) and `/canvaskit.wasm` (7 days). `index.html` (no-cache),
 * `/build-sha.txt`, `/manifest.json` and `/css/fonts.css` (1 hour) fall below
 * the threshold, so the app shell and build marker are always fetched fresh
 * and a new deploy is never masked.
 *
 * Misses fall back to the network untouched, so offline tests and the specs'
 * own `page.route` handlers (which run before context routes) behave as before.
 */

/** Smallest `max-age` (seconds) that counts as long-lived. */
const MIN_MAX_AGE_SECONDS = 86_400;

/** Cheap pre-filter so API calls never enter the route handler. */
const STATIC_ASSET_PATH =
  /\.(?:js|wasm|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico)$/i;

/** Headers of the stored (already decoded) body that must not be replayed. */
const DROPPED_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
]);

type StoredAsset = {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
};

type AssetCache = {
  entries: Map<string, StoredAsset>;
  hits: number;
  stored: number;
  bytesServed: number;
};

function createAssetCache(): AssetCache {
  return {entries: new Map(), hits: 0, stored: 0, bytesServed: 0};
}

/** The origin of the app under test, matching playwright.config.ts. */
function appOrigin(): string {
  return new URL(process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:8082')
    .origin;
}

function isLongLived(cacheControl: string | undefined): boolean {
  if (!cacheControl) {
    return false;
  }
  const value = cacheControl.toLowerCase();
  if (/\bno-(?:cache|store)\b/.test(value)) {
    return false;
  }
  const match = /\bmax-age=(\d+)/.exec(value);
  return !!match && Number(match[1]) >= MIN_MAX_AGE_SECONDS;
}

async function maybeStore(
  cache: AssetCache,
  origin: string,
  response: Response,
): Promise<void> {
  const request = response.request();
  if (request.method() !== 'GET' || response.status() !== 200) {
    return;
  }
  const url = response.url();
  if (!url.startsWith(`${origin}/`) || cache.entries.has(url)) {
    return;
  }
  const headers = response.headers();
  if (!isLongLived(headers['cache-control'])) {
    return;
  }
  try {
    const body = await response.body();
    if (cache.entries.has(url)) {
      return;
    }
    const kept: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers)) {
      if (!DROPPED_HEADERS.has(name.toLowerCase())) {
        kept[name] = value;
      }
    }
    cache.entries.set(url, {status: 200, headers: kept, body});
    cache.stored += 1;
  } catch {
    // The context closed or the body is gone; skip caching this one.
  }
}

/**
 * Populates `cache` from the context's responses and serves later requests
 * for the same URL from it.
 */
async function installAssetCache(
  context: BrowserContext,
  cache: AssetCache,
): Promise<void> {
  const origin = appOrigin();

  context.on('response', response => {
    void maybeStore(cache, origin, response);
  });

  await context.route(
    url => url.origin === origin && STATIC_ASSET_PATH.test(url.pathname),
    async route => {
      const request = route.request();
      const hit =
        request.method() === 'GET'
          ? cache.entries.get(request.url())
          : undefined;
      if (!hit) {
        await route.fallback();
        return;
      }
      cache.hits += 1;
      cache.bytesServed += hit.body.length;
      await route.fulfill({
        status: hit.status,
        headers: hit.headers,
        body: hit.body,
      });
    },
  );
}

function formatCacheSummary(cache: AssetCache): string {
  const mb = (cache.bytesServed / (1024 * 1024)).toFixed(1);
  return `asset cache: ${cache.hits} hits, ${cache.stored} stored, ${mb} MB served from memory`;
}

export {createAssetCache, installAssetCache, formatCacheSummary};
export type {AssetCache};
