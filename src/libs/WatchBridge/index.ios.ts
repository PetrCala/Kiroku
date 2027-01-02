/**
 * Phone-side JS wiring of the Apple Watch bridge (docs/apple-watch.md §6).
 * Whenever a fresh Firebase ID token exists, it is handed (with the current
 * ongoing-session snapshot, and what the watch's screens need to know about
 * the user) to the native `WatchBridge` module, which pushes it to the watch
 * over WatchConnectivity.
 *
 * Known limitation: iOS does not reliably run the RN JS bridge in the
 * background, so pushes only happen while the app is alive/foreground. The
 * watch caches the last token until its expiry and then asks the user to open
 * the app on the phone.
 */
import {NativeEventEmitter, NativeModules} from 'react-native';
import pickBy from 'lodash/pickBy';
import throttle from 'lodash/throttle';
import Onyx from 'react-native-onyx';
import {getKirokuApiEnv} from '@libs/ApiUtils';
import AppStateMonitor from '@libs/AppStateMonitor';
import {getDayStartHour} from '@libs/DayBoundary';
import {getDrinkCount} from '@libs/DrinkEntryUtils';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {withoutRoundPeople} from '@libs/JoinedSessionUtils';
import {isSchemaV2Session} from '@libs/SessionEntries';
import {isOwnDrink} from '@libs/ServingHistory';
import {isSharedSession} from '@libs/SharedSessionUtils';
import Log from '@libs/Log';
import omitHeldSession from '@libs/omitHeldSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Config,
  DrinkingSession,
  HeldSessionDelete,
  Preferences,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import buildWatchProfile from './buildWatchProfile';
import type {WatchBridgeModule, WatchCredentialPayload} from './types';
import * as WatchLink from './WatchLink';

// Under jest the react-native mock has no NativeModules at all, hence the
// optional chain; on a device the module is compiled into the app target.
const WatchBridge: WatchBridgeModule | undefined = NativeModules?.WatchBridge;

const SIGNED_OUT_SENTINEL = 'signed-out';

/** The native module's event for a change on the watch's side. */
const WATCH_STATE_EVENT = 'watchStateChanged';

/** The longest the first push waits for the store. */
const FIRST_SESSION_TIMEOUT_MS = 10 * 1000;

/**
 * No session is written like this. The watch takes it as "no news": a session
 * on its screen stays there.
 */
const UNREAD_SESSION = 'unread';

/** What a push is put together from, besides the account. */
type Source =
  | 'auth'
  | typeof ONYXKEYS.ONGOING_SESSION_DATA
  | typeof ONYXKEYS.CACHED_DRINKING_SESSIONS
  | typeof ONYXKEYS.HELD_SESSION_DELETE
  | typeof ONYXKEYS.PREFERENCES
  | typeof ONYXKEYS.NVP_PREFERRED_LOCALE
  | typeof ONYXKEYS.CONFIG;

/**
 * The sources that haven't been heard from since launch. The watch takes what
 * a push leaves out as gone, so none goes out before all of them have: a live
 * session that isn't read yet would look like an ended one, a flag like one
 * that is off, and an account Firebase hasn't restored like a sign-out. On a
 * device they can arrive in any order.
 *
 * A read that fails at launch can leave Onyx silent for the whole run. So after
 * `FIRST_SESSION_TIMEOUT_MS` the push goes out with what there is, and says
 * nothing about the rest: the session is `UNREAD_SESSION`, and `profile`, which
 * is made of all of these, is left out. Only the account is waited for longer:
 * without it there is no token to send.
 */
const unheardSources = new Set<Source>([
  'auth',
  ONYXKEYS.ONGOING_SESSION_DATA,
  ONYXKEYS.CACHED_DRINKING_SESSIONS,
  ONYXKEYS.HELD_SESSION_DELETE,
  ONYXKEYS.PREFERENCES,
  ONYXKEYS.NVP_PREFERRED_LOCALE,
  ONYXKEYS.CONFIG,
]);
let isStoreOverdue = false;
let isReadyToPush = false;

let ongoingSession: DrinkingSession | undefined;
let sessionsByUser: UserDrinkingSessionsList | undefined;
let heldSessionDelete: HeldSessionDelete | undefined;
let preferences: Preferences | undefined;
let preferredLocale: Locale | undefined;
let config: Config | undefined;
let lastPayloadKey: string | undefined;
let isInitialized = false;

type SerializeOptions = {
  /**
   * The same session in the cached list. One that was shared after it started
   * is marked as such there first.
   */
  storedCopy?: DrinkingSession;

  /**
   * Send only this user's drinks, removed ones included. A shared session can
   * hold everyone's, and a context that is too large is refused whole, the
   * token with it. Not for the old screens: they write the whole session back.
   */
  onlyDrinksOf?: UserID;
};

/**
 * Serialize the ongoing session into the exact shape the watch's Codable model
 * (ios/KirokuWatchCore .../DrinkingSession.swift) decodes: every non-optional
 * field present, legacy drink entries collapsed to plain counts, v2 sessions
 * carrying their `schema_version`, `name`, `visibility` and `entries` map
 * without the people a round was had with, which the watch has no use for,
 * JS-only fields (drinksTimeParts) dropped. Returns undefined when
 * there is nothing live to mirror, so the payload key is omitted (never null:
 * NSNull is not plist-safe).
 */
function serializeOngoingSession(
  session: DrinkingSession | undefined,
  {storedCopy, onlyDrinksOf}: SerializeOptions = {},
): string | undefined {
  if (!session?.ongoing || !session.id) {
    return undefined;
  }
  const base = {
    id: session.id,
    start_time: session.start_time,
    end_time: session.end_time ?? session.start_time,
    blackout: !!session.blackout,
    note: session.note ?? '',
    timezone: getSessionTimezone(session),
    type: session.type ?? CONST.SESSION.TYPES.LIVE,
    ongoing: true,
  };
  if (isSchemaV2Session(session)) {
    const entries = onlyDrinksOf
      ? pickBy(session.entries, entry => isOwnDrink(entry, onlyDrinksOf))
      : session.entries;
    const hasEntries = Object.keys(entries ?? {}).length > 0;
    return JSON.stringify({
      ...base,
      schema_version: session.schema_version,
      ...(session.name !== undefined ? {name: session.name} : {}),
      ...(session.visibility !== undefined
        ? {visibility: session.visibility}
        : {}),
      ...(isSharedSession(session) || isSharedSession(storedCopy)
        ? {shared: true}
        : {}),
      ...(hasEntries ? {entries: withoutRoundPeople(entries)} : {}),
    });
  }
  const drinks: Record<string, Record<string, number>> = {};
  Object.entries(session.drinks ?? {}).forEach(([timestamp, bucket]) => {
    const normalized: Record<string, number> = {};
    Object.entries(bucket ?? {}).forEach(([drinkKey, entry]) => {
      const count = getDrinkCount(entry);
      if (count > 0) {
        normalized[drinkKey] = count;
      }
    });
    if (Object.keys(normalized).length > 0) {
      drinks[timestamp] = normalized;
    }
  });
  const hasDrinks = Object.keys(drinks).length > 0;
  return JSON.stringify({
    ...base,
    ...(hasDrinks ? {drinks} : {}),
  });
}

/**
 * Nobody is signed in. Whether a person signed out, or the login ended by
 * itself, is stored by the native module (`markSignOut`). Deduped like the
 * credential.
 */
function clearCredential(): void {
  if (lastPayloadKey === SIGNED_OUT_SENTINEL) {
    return;
  }
  lastPayloadKey = SIGNED_OUT_SENTINEL;
  WatchBridge?.clearCredential();
}

/**
 * Gather the current credential (+ ongoing-session snapshot and profile) and
 * hand it to the native module. Deduped here on the composed payload; the
 * native side dedupes again as a backstop before touching WCSession.
 */
async function pushCredentialToWatch(): Promise<void> {
  if (!WatchBridge) {
    return;
  }
  const auth = getFirebaseAuth();
  // `currentUser` is null for everybody until Firebase has loaded the stored
  // user, and the watch clears what it holds when it hears of a sign-out.
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    clearCredential();
    return;
  }
  try {
    // Returns the cached token unless it is about to expire; only then does it
    // hit the network, so this is cheap to call on every trigger.
    const result = await user.getIdTokenResult();
    if (auth.currentUser !== user || WatchLink.isLeaving(user)) {
      // Signed out, or signing out, while the token was on its way. That has
      // its own push.
      return;
    }
    const standalone = WatchLink.isStandalone();
    const linkCode = WatchLink.getLinkCode(user);
    const watchRebuild = FeatureFlags.isEnabled('WATCH_REBUILD');
    const sessions = omitHeldSession(sessionsByUser, heldSessionDelete)?.[
      user.uid
    ];
    const ongoingSessionId = ongoingSession?.id;
    const isSessionUnread =
      isStoreOverdue && unheardSources.has(ONYXKEYS.ONGOING_SESSION_DATA);
    const isProfileUnread = isStoreOverdue && unheardSources.size > 0;
    const ongoingSessionJson = isSessionUnread
      ? UNREAD_SESSION
      : serializeOngoingSession(ongoingSession, {
          storedCopy: ongoingSessionId
            ? sessions?.[ongoingSessionId]
            : undefined,
          onlyDrinksOf: watchRebuild ? user.uid : undefined,
        });
    const hasProfile = watchRebuild && !isProfileUnread;
    const profileJson = hasProfile
      ? JSON.stringify(
          buildWatchProfile({
            userID: user.uid,
            preferences,
            sessions,
            ongoingSessionId,
            locale: preferredLocale,
            autoCloseDefaultHours: config?.auto_close_default_hours,
            dayStartHour: getDayStartHour(preferences),
          }),
        )
      : undefined;
    const payload: WatchCredentialPayload = {
      idToken: result.token,
      uid: user.uid,
      expiresAt: new Date(result.expirationTime).getTime(),
      apiEnv: getKirokuApiEnv(),
      // Always true. The watch still asks: without it a session it starts on
      // its own is a legacy one, and the rebuilt screens stay off.
      sessionsV2Schema: true,
      watchRebuild,
      ...(ongoingSessionJson ? {ongoingSession: ongoingSessionJson} : {}),
      ...(profileJson ? {profile: profileJson} : {}),
      ...(standalone !== undefined ? {standalone} : {}),
      ...(linkCode ? {linkCode} : {}),
    };
    const payloadKey = [
      payload.uid,
      payload.idToken,
      payload.expiresAt,
      payload.apiEnv,
      payload.sessionsV2Schema,
      payload.watchRebuild,
      ongoingSessionJson ?? '',
      profileJson ?? '',
      standalone ?? '',
      linkCode ?? '',
    ].join('|');
    if (payloadKey === lastPayloadKey) {
      return;
    }
    lastPayloadKey = payloadKey;
    WatchBridge.updateCredential(payload);
  } catch (error) {
    Log.hmmm('[WatchBridge] Failed to push the credential to the watch', {
      error,
    });
  }
}

// Leading edge makes the first trigger of a burst (e.g. login) push
// immediately; the trailing edge guarantees the final state of a tap burst
// lands. 2s keeps the watch close behind while capping WCSession traffic.
const throttledPush = throttle(pushCredentialToWatch, 2000);

function requestPush(): void {
  if (isReadyToPush) {
    throttledPush();
  }
}

/** Let the pushes go once there is nothing left to wait for. */
function stopWaitingIfReady(): void {
  const isWaiting = isStoreOverdue
    ? unheardSources.has('auth')
    : unheardSources.size > 0;
  if (isReadyToPush || isWaiting) {
    return;
  }
  // Onyx can report a key as empty first and its value a tick later.
  setTimeout(() => {
    isReadyToPush = true;
    requestPush();
  }, 0);
}

/** A source has said something, for the first time or again. */
function onSourceChange(source: Source): void {
  requestPush();
  if (unheardSources.delete(source)) {
    stopWaitingIfReady();
  }
}

/** Get the watch a link code if it needs one, and send it. */
async function updateWatchLink(): Promise<void> {
  if (await WatchLink.refreshLinkCode()) {
    requestPush();
  }
}

/**
 * A person is signing out or closing the account. When the login has ended by
 * then, the watch was told so before this was stored, and is told again.
 */
async function markSignOut(): Promise<void> {
  if (!WatchBridge) {
    return;
  }
  await WatchLink.markSignOut();
  if (!getFirebaseAuth().currentUser) {
    lastPayloadKey = undefined;
    clearCredential();
  }
}

/** The sign-out failed. What it held back goes out now. */
function cancelSignOut(): void {
  if (!WatchBridge) {
    return;
  }
  WatchLink.cancelSignOut();
  requestPush();
  updateWatchLink();
}

function init(): void {
  if (isInitialized || !WatchBridge) {
    return;
  }
  isInitialized = true;
  setTimeout(() => {
    isStoreOverdue = true;
    stopWaitingIfReady();
  }, FIRST_SESSION_TIMEOUT_MS);

  // Fires on login, sign-out, and every token refresh, including the forced
  // `getIdToken(true)` the 407 path runs in Middleware/Reauthentication.ts,
  // so one listener covers "after login" and "after the 407 refresh".
  getFirebaseAuth().onIdTokenChanged(user => {
    if (!user) {
      // At once, so that the native module hears of every sign-out, however
      // soon somebody signs in again: the watch needs a new link code then.
      clearCredential();
    }
    onSourceChange('auth');
    updateWatchLink();
  });

  // App foreground: the recovery path after long background gaps, during
  // which no refresh could run (see the limitation note above).
  AppStateMonitor.addBecameActiveListener(() => {
    requestPush();
    updateWatchLink();
  });

  // The watch linked or unlinked itself, its app was installed, or another
  // watch took over.
  new NativeEventEmitter(WatchBridge).addListener(WATCH_STATE_EVENT, () => {
    updateWatchLink();
  });

  // A flag switched remotely reaches the watch without a restart. Its own
  // sign-in depends on one of them, or on the config that was only just read.
  let wasStandalone = WatchLink.isStandalone();
  FeatureFlags.subscribe(() => {
    requestPush();
    const standalone = WatchLink.isStandalone();
    if (standalone === wasStandalone) {
      return;
    }
    wasStandalone = standalone;
    updateWatchLink();
  });

  // Ongoing-session changes; sign-out's Onyx.clear and the finalize/discard
  // `Onyx.set(null)` land here too and clear the mirrored snapshot.
  // This is module-scope bridge wiring with no React context to hang a
  // useOnyx on, the same pattern as HttpUtils' NETWORK connection.
  // eslint-disable-next-line rulesdir/no-onyx-connect
  Onyx.connect({
    key: ONYXKEYS.ONGOING_SESSION_DATA,
    callback: value => {
      ongoingSession = value ?? undefined;
      onSourceChange(ONYXKEYS.ONGOING_SESSION_DATA);
    },
  });

  Onyx.connectWithoutView({
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    callback: value => {
      sessionsByUser = value ?? undefined;
      onSourceChange(ONYXKEYS.CACHED_DRINKING_SESSIONS);
    },
  });

  // A session the user just deleted stays in the list while that can be undone.
  Onyx.connectWithoutView({
    key: ONYXKEYS.HELD_SESSION_DELETE,
    callback: value => {
      heldSessionDelete = value ?? undefined;
      onSourceChange(ONYXKEYS.HELD_SESSION_DELETE);
    },
  });

  Onyx.connectWithoutView({
    key: ONYXKEYS.PREFERENCES,
    callback: value => {
      preferences = value ?? undefined;
      onSourceChange(ONYXKEYS.PREFERENCES);
    },
  });

  Onyx.connectWithoutView({
    key: ONYXKEYS.NVP_PREFERRED_LOCALE,
    callback: value => {
      preferredLocale = value ?? undefined;
      onSourceChange(ONYXKEYS.NVP_PREFERRED_LOCALE);
    },
  });

  // Also says that the flags have their overrides: `FeatureFlags` reads them
  // from the same key.
  Onyx.connectWithoutView({
    key: ONYXKEYS.CONFIG,
    callback: value => {
      config = value ?? undefined;
      onSourceChange(ONYXKEYS.CONFIG);
    },
  });
}

export default {
  init,
  markSignOut,
  cancelSignOut,
  resumeLogin: WatchLink.resumeLogin,
  unlink: WatchLink.unlink,
};
export {pushCredentialToWatch, serializeOngoingSession};
