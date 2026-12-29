import type {Page, Request} from '@playwright/test';
import {expect} from '@playwright/test';
import {HomePage} from '../pages/HomePage';
import {fetchAnswer} from './fetchAnswer';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

type AppOpenResponse = {jsonCode?: number; onyxData?: OnyxUpdate[]};

type AppConfig = Record<string, unknown>;

/** What a spec gets back from `overrideRemoteFeatureFlags`. */
type RemoteFeatureFlags = {
  /** Replace the overrides served on every later app-open response. */
  set: (flags: Record<string, unknown>) => void;
  /** The config (overrides included) the app was last served, if any. */
  lastServedConfig: () => AppConfig | undefined;
  /** Resolve once the next app-open response has been handed to the app. */
  nextAppOpen: () => Promise<void>;
};

// Both `OpenApp` and `ReconnectApp` hit `GET /v1/app/open` (see
// src/libs/API/kirokuRoutes.ts). Matched on the pathname so the query string
// and the API host (dev, staging, a preview channel) don't matter.
function isAppOpen(request: Request): boolean {
  return (
    request.method() === 'GET' &&
    new URL(request.url()).pathname.endsWith('/v1/app/open')
  );
}

/**
 * Serve the real `GET /v1/app/open` response with `config.feature_flags`
 * replaced by `flags`, so a spec can exercise remote overrides (kill switches)
 * without writing the dev RTDB `config` node, which is global: a real override
 * would change the app for every dev user and every other test run.
 *
 * `flags` fully replaces whatever overrides the backend holds, so the baseline
 * is deterministic: pass `{}` to get the compile-time defaults from
 * `CONST.FEATURES`. Attach before the first navigation.
 */
type OverrideOptions = {
  /**
   * Rewrite the rest of the app-open `onyxData` in the same interception, for
   * a spec that also needs to shape what the app boots with (two `page.route`
   * handlers cannot compose: each fetches and fulfils on its own).
   */
  transformOnyxData?: (updates: OnyxUpdate[]) => OnyxUpdate[];
};

export async function overrideRemoteFeatureFlags(
  page: Page,
  flags: Record<string, unknown>,
  options: OverrideOptions = {},
): Promise<RemoteFeatureFlags> {
  let currentFlags = flags;
  let servedConfig: AppConfig | undefined;
  let waiters: Array<() => void> = [];

  await page.route(
    url => url.pathname.endsWith('/v1/app/open'),
    async route => {
      if (!isAppOpen(route.request())) {
        await route.continue();
        return;
      }
      const response = await fetchAnswer(route);
      if (!response) {
        return;
      }
      if (!response.ok()) {
        await route.fulfill({response});
        return;
      }
      const body = (await response.json()) as AppOpenResponse;
      const updates = options.transformOnyxData
        ? options.transformOnyxData(body.onyxData ?? [])
        : (body.onyxData ?? []);
      const configUpdate = updates.find(update => update.key === 'config');
      const config: AppConfig = {
        ...((configUpdate?.value as AppConfig | null) ?? {}),
        feature_flags: currentFlags,
      };
      if (configUpdate) {
        configUpdate.value = config;
      } else {
        updates.push({onyxMethod: 'set', key: 'config', value: config});
      }
      servedConfig = config;
      await route.fulfill({response, json: {...body, onyxData: updates}});
      const resolved = waiters;
      waiters = [];
      resolved.forEach(resolve => resolve());
    },
  );

  return {
    set: nextFlags => {
      currentFlags = nextFlags;
    },
    lastServedConfig: () => servedConfig,
    nextAppOpen: () =>
      new Promise<void>(resolve => {
        waiters.push(resolve);
      }),
  };
}

type PusherChannel = {
  subscribed: boolean;
  callbacks: {get: (eventName: string) => unknown[] | undefined};
  emit: (eventName: string, data: unknown) => void;
};
type PusherWindow = {
  getPusherInstance?: () => {
    channel: (name: string) => PusherChannel | undefined;
  } | null;
};

/**
 * Deliver a `configUpdate` event on the public `config` channel to the app's
 * own Pusher client, as if kiroku-api had broadcast `config` after an admin
 * change. Uses the debug `window.getPusherInstance` hook
 * (src/libs/Pusher/pusher.ts) and `channel.emit`, which runs the app's bound
 * handler locally; nothing is sent to Pusher, so no shared state changes.
 *
 * The app binds its handler only once the real subscription succeeds, so this
 * waits for a bound `configUpdate` listener first; an earlier emit would be
 * dropped, just as no real broadcast can reach an unsubscribed client.
 */
export async function emitConfigUpdate(
  page: Page,
  config: AppConfig,
): Promise<void> {
  await page.waitForFunction(
    () => {
      const channel = (window as unknown as PusherWindow)
        .getPusherInstance?.()
        ?.channel('config');
      return (
        !!channel?.subscribed &&
        (channel.callbacks.get('configUpdate')?.length ?? 0) > 0
      );
    },
    undefined,
    {timeout: 30_000},
  );
  await page.evaluate(nextConfig => {
    (window as unknown as PusherWindow)
      .getPusherInstance?.()
      ?.channel('config')
      ?.emit('configUpdate', nextConfig);
  }, config);
}

/**
 * What Onyx has persisted under `key` (IndexedDB `OnyxDB`), or `undefined` when
 * it holds nothing. Reads storage, not React, so it shows whether a value
 * reached the app even when nothing re-rendered.
 */
export async function readPersistedOnyxValue(
  page: Page,
  key: string,
): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(
    onyxKey =>
      new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const open = indexedDB.open('OnyxDB');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const read = open.result
            .transaction('keyvaluepairs', 'readonly')
            .objectStore('keyvaluepairs')
            .get(onyxKey);
          read.onerror = () => reject(read.error);
          read.onsuccess = () =>
            resolve(read.result as Record<string, unknown> | undefined);
        };
      }),
    key,
  );
}

/**
 * Removes what Onyx has persisted under `keys`, as if this browser had never
 * held it. The signed-in state the suite reuses was saved from a running app, so
 * it holds whatever that app had read. Done on a blank page of the app's origin:
 * call it before the app boots.
 */
export async function forgetPersistedOnyxValues(
  page: Page,
  keys: string[],
): Promise<void> {
  const blank = '**/e2e-blank';
  await page.route(blank, route =>
    route.fulfill({contentType: 'text/html', body: '<!doctype html>'}),
  );
  await page.goto('/e2e-blank');
  await page.evaluate(async onyxKeys => {
    // Opening a store that isn't there would create an empty one, which the app
    // could not use.
    const databases = await indexedDB.databases();
    if (!databases.some(database => database.name === 'OnyxDB')) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('OnyxDB');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const transaction = open.result.transaction(
          'keyvaluepairs',
          'readwrite',
        );
        const store = transaction.objectStore('keyvaluepairs');
        onyxKeys.forEach(key => store.delete(key));
        transaction.oncomplete = () => {
          open.result.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  }, keys);
  await page.unroute(blank);
}

/**
 * The `feature_flags` Onyx has persisted for `config`, or `undefined` when the
 * key or the field is absent.
 */
export async function readPersistedFeatureFlags(page: Page): Promise<unknown> {
  return (await readPersistedOnyxValue(page, 'config'))?.feature_flags;
}

/**
 * The flags that keep a session on the legacy write path: whole-session
 * `POST /v1/sessions/update`, with drinks in `drinks` rather than `entries`.
 * Both are needed. `SESSIONS_V2_SCHEMA` alone still writes whole sessions, but
 * their drinks move to `entries`.
 */
export const LEGACY_SESSION_FLAGS = {
  SESSION_OPS: false,
  SESSIONS_V2_SCHEMA: false,
};

/**
 * Open Home with `flags` served as the only remote overrides, so the dev RTDB's
 * own overrides don't reach this page. It goes through the app-open response,
 * so it also works on a deployed build (no `window.kirokuE2E`) and across
 * reloads. Resolves once the app has stored the flags, so a session started
 * afterwards follows them.
 */
export async function openHomeWithRemoteFlags(
  page: Page,
  flags: Record<string, unknown>,
  options: OverrideOptions = {},
): Promise<void> {
  await overrideRemoteFeatureFlags(page, flags, options);
  const homePage = new HomePage(page);
  await homePage.goto();
  await expect(homePage.screen()).toBeVisible();
  await expect.poll(() => readPersistedFeatureFlags(page)).toEqual(flags);
}

/**
 * Open Home with this page pinned to the legacy session write path, whatever
 * the build defaults or the dev RTDB overrides say, for specs that read
 * `/v1/sessions/update` bodies.
 */
export function openHomeOnLegacySessionWrites(page: Page): Promise<void> {
  return openHomeWithRemoteFlags(page, LEGACY_SESSION_FLAGS);
}
