import {expect, type Locator, type Page} from '@playwright/test';
import {overrideRemoteFeatureFlags} from './featureFlags';

/**
 * An account's first run, faked for one page: the signed-in test account looks
 * as if it had just signed up, and nothing it does reaches the server.
 */

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

type JsonRecord = Record<string, unknown>;

/** A write the app sent, answered here instead of by the server. */
type FakedWrite = {path: string; body: JsonRecord};

type FirstRunOptions = {
  /** The only remote flag overrides, as for `overrideRemoteFeatureFlags` */
  flags: Record<string, unknown>;

  /** Whether the account is past onboarding, and lands on an empty Home */
  isOnboarded?: boolean;

  /** Preferences on top of the account's own, e.g. `usual_drinks` or `theme` */
  preferences?: JsonRecord;

  /** The language chosen before. Without one the app falls back to its own. */
  locale?: string;
};

type FirstRun = {
  /** Every write so far, oldest first */
  writes: FakedWrite[];

  /** The bodies of the writes to a path, such as `/v1/preferences` */
  writesTo: (path: string) => JsonRecord[];
};

/** kiroku-api, whichever environment the build talks to. */
function isApiHost(url: URL): boolean {
  return /^api(-[a-z]+)?\.kiroku\.cz$/.test(url.hostname);
}

/**
 * The call that saves a chosen username on the Firebase account as well. The
 * sign-in's own calls go to the same host under other names.
 */
function isFirebaseProfileUpdate(url: URL): boolean {
  return (
    url.hostname === 'identitytoolkit.googleapis.com' &&
    url.pathname.endsWith('/accounts:update')
  );
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null;
}

/**
 * The user record of a new account. The page starts from the cached sign-in,
 * whose store still holds the real record, so what has to go is set to null,
 * not left out.
 */
function toNewUser(record: JsonRecord, isOnboarded: boolean): JsonRecord {
  const now = Date.now();
  return {
    ...record,
    friends: null,
    friend_requests: null,
    earliest_session_at: null,
    profile: {
      ...(isRecord(record.profile) ? record.profile : {}),
      username_chosen: isOnboarded,
    },
    ...(isOnboarded
      ? {onboarding: {completed_at: now, last_visited_path: null}}
      : {
          agreed_to_terms_at: null,
          agreed_to_terms_version: null,
          onboarding: {
            created_at: now,
            completed_at: null,
            last_visited_path: null,
          },
        }),
  };
}

function toNewAccount(
  updates: OnyxUpdate[],
  {isOnboarded = false, preferences = {}, locale}: FirstRunOptions,
): OnyxUpdate[] {
  const rewritten = updates
    .filter(
      ({key}) => key !== 'nvp_preferredLocale' && key !== 'nvp_onboarding',
    )
    .map(update => {
      if (!isRecord(update.value)) {
        return update;
      }
      if (update.key === 'userDataList') {
        return {
          ...update,
          value: Object.fromEntries(
            Object.entries(update.value).map(([uid, record]) => [
              uid,
              isRecord(record) ? toNewUser(record, isOnboarded) : record,
            ]),
          ),
        };
      }
      if (update.key === 'cachedDrinkingSessions') {
        return {
          ...update,
          onyxMethod: 'set',
          value: Object.fromEntries(
            Object.keys(update.value).map(uid => [uid, {}]),
          ),
        };
      }
      if (update.key === 'preferences') {
        return {
          ...update,
          onyxMethod: 'set',
          value: {
            ...update.value,
            usual_drinks: undefined,
            // Past Home's one-time screen for the feed, which covers it.
            feed_intro_seen_at: Date.now(),
            ...preferences,
            locale,
          },
        };
      }
      return update;
    });
  return [
    ...rewritten,
    {
      onyxMethod: 'set',
      key: 'nvp_preferredLocale',
      value: locale ?? null,
    },
    {onyxMethod: 'set', key: 'ongoingSessionData', value: null},
    ...(isOnboarded
      ? []
      : [{onyxMethod: 'set', key: 'nvp_termsAcceptedVersion', value: null}]),
    ...(typeof preferences.theme === 'string'
      ? [{onyxMethod: 'set', key: 'preferredTheme', value: preferences.theme}]
      : []),
  ];
}

/**
 * Serve the account to this page as one on its first run, and answer every
 * write to kiroku-api with an empty success, so the shared dev account keeps
 * what it has. Reads still go through, except the account's own sessions,
 * which are gone. Attach before the first navigation.
 *
 * Of Firebase's requests only the profile update is answered here. The rest
 * keep the sign-in alive and have to pass.
 */
export async function serveFirstRun(
  page: Page,
  options: FirstRunOptions,
): Promise<FirstRun> {
  const writes: FakedWrite[] = [];
  const emptySuccess = {jsonCode: 200, onyxData: []};

  // The page's routes go before the page does (`authedPage` in auth.ts), and the
  // app can still send a write in between. The context's stay until it closes.
  await page.context().route(
    url => isApiHost(url) || isFirebaseProfileUpdate(url),
    async route => {
      if (route.request().method() === 'GET') {
        await route.fallback();
        return;
      }
      // Rejects for a write that was answered below just before.
      await route.fulfill({json: emptySuccess}).catch(() => {});
    },
  );
  await page.route(isApiHost, async route => {
    const request = route.request();
    const {pathname} = new URL(request.url());
    if (request.method() === 'GET') {
      if (/\/v1\/users\/[^/]+\/sessions$/.test(pathname)) {
        await route.fulfill({json: emptySuccess});
        return;
      }
      await route.fallback();
      return;
    }
    const body: unknown = request.postDataJSON();
    writes.push({path: pathname, body: isRecord(body) ? body : {}});
    await route.fulfill({json: emptySuccess});
  });
  await page.route(isFirebaseProfileUpdate, async route => {
    const body: unknown = route.request().postDataJSON();
    await route.fulfill({
      json: {displayName: isRecord(body) ? body.displayName : undefined},
    });
  });
  // What the page does is only in its own store, so the account is served once
  // and a later app open (a reconnect, a reload) leaves the store as it is.
  let isServed = false;
  // Later than the route above, so it is asked first about `/v1/app/open`.
  await overrideRemoteFeatureFlags(page, options.flags, {
    transformOnyxData: updates => {
      if (isServed) {
        return updates.filter(({key}) => key === 'config');
      }
      isServed = true;
      return toNewAccount(updates, options);
    },
  });

  return {
    writes,
    writesTo: path =>
      writes.filter(write => write.path === path).map(({body}) => body),
  };
}

/**
 * Wait for the onboarding modal, past the verify-email screen that a dev build
 * shows an unverified account. It opens on `step`, the first one unless the
 * account got further before.
 */
export async function reachOnboarding(
  page: Page,
  step: Locator = page.getByTestId('TermsScreen'),
): Promise<void> {
  const skipVerification = page.getByRole('button', {
    name: /^(Skip verification|Přeskočit ověření)/,
  });
  await expect(async () => {
    if (await skipVerification.isVisible()) {
      await skipVerification.click({timeout: 2_000});
    }
    await expect(step).toBeVisible({timeout: 2_000});
    await expect(skipVerification).toBeHidden({timeout: 500});
  }).toPass({timeout: 45_000});
}
