/**
 * Phone-side JS wiring of the Apple Watch credential bridge (Phase 3 of
 * docs/apple-watch-mvp.md). Whenever a fresh Firebase ID token exists, it is
 * handed (with the current ongoing-session snapshot) to the native
 * `WatchBridge` module, which pushes it to the watch over WatchConnectivity.
 *
 * Known limitation: iOS does not reliably run the RN JS bridge in the
 * background, so pushes only happen while the app is alive/foreground. The
 * watch caches the last token until its expiry and then asks the user to open
 * the app on the phone.
 */
import {NativeEventEmitter, NativeModules} from 'react-native';
import throttle from 'lodash/throttle';
import Onyx from 'react-native-onyx';
import {getKirokuApiEnv} from '@libs/ApiUtils';
import AppStateMonitor from '@libs/AppStateMonitor';
import {getDrinkCount} from '@libs/DrinkEntryUtils';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {isSchemaV2Session} from '@libs/SessionEntries';
import Log from '@libs/Log';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {WatchBridgeModule, WatchCredentialPayload} from './types';
import * as WatchLink from './WatchLink';

// Under jest the react-native mock has no NativeModules at all, hence the
// optional chain; on a device the module is compiled into the app target.
const WatchBridge: WatchBridgeModule | undefined = NativeModules?.WatchBridge;

const SIGNED_OUT_SENTINEL = 'signed-out';

/** The native module's event for a change on the watch's side. */
const WATCH_STATE_EVENT = 'watchStateChanged';

/** The longest the first push waits to hear whether a session is live. */
const FIRST_SESSION_TIMEOUT_MS = 10 * 1000;

/** No session is written like this, and the watch takes it as "no news". */
const UNREAD_SESSION = 'unread';

let ongoingSessionJson: string | undefined;
let lastPayloadKey: string | undefined;
let isInitialized = false;

/** Resolves once Onyx has said for the first time whether a session is live. */
let reportFirstSession: () => void = () => {};
const firstSessionReport = new Promise<void>(resolve => {
  reportFirstSession = resolve;
});

/**
 * Serialize the ongoing session into the exact shape the watch's Codable model
 * (ios/KirokuWatchCore .../DrinkingSession.swift) decodes: every non-optional
 * field present, legacy drink entries collapsed to plain counts, v2 sessions
 * carrying their `schema_version`, `name`, `visibility` and `entries` map
 * verbatim, JS-only fields (drinksTimeParts) dropped. Returns undefined when
 * there is nothing live to mirror, so the payload key is omitted (never null:
 * NSNull is not plist-safe).
 */
function serializeOngoingSession(
  session: DrinkingSession | undefined,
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
    const hasEntries = Object.keys(session.entries ?? {}).length > 0;
    return JSON.stringify({
      ...base,
      schema_version: session.schema_version,
      ...(session.name !== undefined ? {name: session.name} : {}),
      ...(session.visibility !== undefined
        ? {visibility: session.visibility}
        : {}),
      ...(hasEntries ? {entries: session.entries} : {}),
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
 * Gather the current credential (+ ongoing-session snapshot) and hand it to
 * the native module. Deduped here on the composed payload; the native side
 * dedupes again as a backstop before touching WCSession.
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
    const payload: WatchCredentialPayload = {
      idToken: result.token,
      uid: user.uid,
      expiresAt: new Date(result.expirationTime).getTime(),
      apiEnv: getKirokuApiEnv(),
      sessionsV2Schema: FeatureFlags.isEnabled('SESSIONS_V2_SCHEMA'),
      ...(ongoingSessionJson ? {ongoingSession: ongoingSessionJson} : {}),
      ...(standalone !== undefined ? {standalone} : {}),
      ...(linkCode ? {linkCode} : {}),
    };
    const payloadKey = [
      payload.uid,
      payload.idToken,
      payload.expiresAt,
      payload.apiEnv,
      payload.sessionsV2Schema,
      ongoingSessionJson ?? '',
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
//
// A payload without `ongoingSession` says that there is no session, so the
// first push waits until that is known: for one read of the storage that the
// app's screens wait for too. When that never ends, the token goes out all the
// same, with a session the watch can't read.
const throttledPush = throttle(
  () => firstSessionReport.then(pushCredentialToWatch),
  2000,
);

/** Get the watch a link code if it needs one, and send it. */
async function updateWatchLink(): Promise<void> {
  if (await WatchLink.refreshLinkCode()) {
    throttledPush();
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
  throttledPush();
  updateWatchLink();
}

function init(): void {
  if (isInitialized || !WatchBridge) {
    return;
  }
  isInitialized = true;
  ongoingSessionJson = UNREAD_SESSION;
  setTimeout(reportFirstSession, FIRST_SESSION_TIMEOUT_MS);

  // Fires on login, sign-out, and every token refresh, including the forced
  // `getIdToken(true)` the 407 path runs in Middleware/Reauthentication.ts,
  // so one listener covers "after login" and "after the 407 refresh".
  getFirebaseAuth().onIdTokenChanged(user => {
    if (user) {
      throttledPush();
    } else {
      // At once, so that the native module hears of every sign-out, however
      // soon somebody signs in again: the watch needs a new link code then.
      clearCredential();
    }
    updateWatchLink();
  });

  // App foreground: the recovery path after long background gaps, during
  // which no refresh could run (see the limitation note above).
  AppStateMonitor.addBecameActiveListener(() => {
    throttledPush();
    updateWatchLink();
  });

  // The watch linked or unlinked itself, its app was installed, or another
  // watch took over.
  new NativeEventEmitter(WatchBridge).addListener(WATCH_STATE_EVENT, () => {
    updateWatchLink();
  });

  // The flag was switched, or the config that says so was only just read.
  let wasStandalone = WatchLink.isStandalone();
  FeatureFlags.subscribe(() => {
    const standalone = WatchLink.isStandalone();
    if (standalone === wasStandalone) {
      return;
    }
    wasStandalone = standalone;
    throttledPush();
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
      ongoingSessionJson = serializeOngoingSession(value ?? undefined);
      reportFirstSession();
      throttledPush();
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
