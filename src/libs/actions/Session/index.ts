import type {Auth} from 'firebase/auth';
import {signOut as fbSignOut} from 'firebase/auth';
import Onyx from 'react-native-onyx';
import * as ErrorUtils from '@libs/ErrorUtils';
import HttpUtils from '@libs/HttpUtils';
import {KEYS_TO_PRESERVE} from '@userActions/App';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as PushNotification from '@userActions/PushNotification';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';
import * as SessionDelete from '@userActions/SessionDelete';
import * as Subscriptions from '@userActions/Subscriptions';
import Log from '@libs/Log';
import Navigation from '@libs/Navigation/Navigation';
import navigationRef from '@libs/Navigation/navigationRef';
import * as Pusher from '@libs/Pusher/pusher';
import WatchBridge from '@libs/WatchBridge';
import Timing from '@userActions/Timing';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';
import ERRORS from '@src/ERRORS';
import clearCache from './clearCache';

let hasCheckedAutoLogin = false;
Onyx.connect({
  key: ONYXKEYS.HAS_CHECKED_AUTO_LOGIN,
  callback: value => (hasCheckedAutoLogin = value ?? false),
});

/** Returns the callback as is: Kiroku has no anonymous users to block. */
function checkIfActionIsAllowed<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TCallback extends ((...args: any[]) => any) | void,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
>(callback: TCallback, isAnonymousAction = false): TCallback | (() => void) {
  return callback;
}

/**
 * Clear the login information when the user goes back to first Login step
 */
function clearSignInData() {
  Onyx.multiSet({
    [ONYXKEYS.FORMS.AUTH_FORM]: null,
    [ONYXKEYS.FORMS.AUTH_FORM_DRAFT]: null,
  });
}

/**
 * Reset all current params of the Home route
 */
function resetHomeRouteParams() {
  Navigation.isNavigationReady().then(() => {
    // `getState` returns nothing until the first navigation.
    const routes = navigationRef.current?.getState()?.routes;
    const homeRoute = routes?.find(route => route.name === SCREENS.HOME);

    const emptyParams: Record<string, undefined> = {};
    Object.keys(homeRoute?.params ?? {}).forEach(paramKey => {
      emptyParams[paramKey] = undefined;
    });

    Navigation.setParams(emptyParams, homeRoute?.key ?? '');
  });
}

/** Save the information about whether the app has attempted to auto login the user */
function setHasCheckedAutoLogin(val: boolean) {
  if (hasCheckedAutoLogin === val) {
    return;
  }
  // Update the in-memory cache synchronously so subsequent calls in the same tick observe the new value
  // before the Onyx.merge callback runs. Without this, a rapid false→true sequence on InitialScreen focus
  // can collapse to false because the second call still sees the old cache and short-circuits.
  hasCheckedAutoLogin = val;
  Onyx.merge(ONYXKEYS.HAS_CHECKED_AUTO_LOGIN, val);
}

/**
 * Put any logic that needs to run when we are signed out here. `SignOutCleanup` runs it whenever the login ends, whether this tab or another one signed out.
 * - Cancels pending network calls - any lingering requests are discarded to prevent unwanted storage writes
 * - Clears all current params of the Home route - the login page URL should not contain any parameter
 */
function cleanupSession() {
  // An answer that lands after the store is cleared would put this user's data
  // into the next account's.
  HttpUtils.cancelPendingRequests();
  // Tear down the realtime socket so stale `private-user-<uid>` subscriptions
  // don't survive logout. Without this the socket is reused across account
  // switches on the same device, leaving the previous user's channel bound and
  // leaking their onyxApiUpdate stream into the next user's Onyx store.
  Pusher.disconnect();
  // Drop any queued/in-flight writes so the previous user's pending requests are
  // never replayed under the next account that signs in on this device.
  PersistedRequests.clear();
  // The same for the answers they already got and that are not applied yet.
  QueuedOnyxUpdates.clear();
  // A delete still waiting out its undo goes with them: its timer would
  // otherwise put it in the queue after the user is gone.
  SessionDelete.forgetHeldSessionDelete();
  // So does a round whose removal is still waiting out its undo.
  DrinkRemoval.forgetHeldDrinkRemoval();
  resetHomeRouteParams();
  // Wipe the entire Onyx store except the device-/build-level allowlist
  // (`KEYS_TO_PRESERVE`). This is the security-critical step of sign-out and of
  // account deletion (CloseAccount routes through this same path): every per-user
  // key is cleared by DEFAULT rather than by a hand-maintained denylist, so a key
  // added later can't silently leak across an account switch. This subsumes the
  // keys we used to null out by hand and adds the ones that previously survived —
  // USER_LOCATION, USER_PRIVATE_DATA (incl. DOB), DATA_VISIBILITY, PREFERENCES,
  // USER, the drinking-session/drinks/session-location collections, and the
  // admin-only feedback/bug lists — plus the SESSION token + email and the
  // CREDENTIALS key. Notable knock-on effects that the old explicit clears
  // covered and `Onyx.clear` keeps covering:
  //  - IS_LOADING_APP is removed, so a stale `false` can't open the
  //    onboarding/terms readiness gates before the next bootstrap finishes.
  //  - USER_DATA_HYDRATED is removed: the onboarding gate reads it as `=== true`,
  //    so a removed key and an explicit `false` are equivalent — this session's
  //    "app/open delivered the user record" proof can't carry into the next
  //    sign-in (the returning-user fix, #1435).
  //  - USER_DATA_LIST is removed, so a poisoned/mid-onboarding record can't
  //    re-route an already-onboarded user back into onboarding (2026-06-11 repro).
  //  - ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT is removed, so the next
  //    (per-user) update sequence isn't compared against the prior account's
  //    counter and silently skipped.
  // `Onyx.clear` re-applies the preserved keys' initial states, so the next
  // sign-in's `openApp` rehydrates a clean store. On native this complements the
  // `clearCache()` below, which wipes the on-disk image cache Onyx doesn't own;
  // on web `Onyx.clear` is what actually purges the store (clearCache is a no-op).
  Onyx.clear(KEYS_TO_PRESERVE);
  clearCache().then(() => {
    Log.info('Cleared all cache data', true, {}, true);
  });
  Timing.clearData();
}

type SignOutOptions = {
  /**
   * `false` when the login ended by itself, or was never complete, and nobody
   * asked to be signed out. An Apple Watch with a sign-in of its own then keeps
   * it, together with the drinks it hasn't sent yet.
   */
  isByPerson?: boolean;
};

/**
 * Signs out the user from the app. All errors should be handled within this function.
 *
 * @param auth Auth object from firebase
 */
async function signOut(auth: Auth, {isByPerson = true}: SignOutOptions = {}) {
  try {
    // A delete that could still be undone has to go out while there's a user to
    // send it as. Bounded too.
    await SessionDelete.sendHeldSessionDeleteBeforeSignOut();
    // Unregister this device first: the server call needs the still-valid ID
    // token, and it can't be queued (cleanupSession drops the queue). Bounded
    // and never throws, so sign-out can't hang on it. With no current user
    // (account just deleted, the server already dropped its devices) only the
    // local FCM token is deleted. The Apple Watch's own sign-in ends the same
    // way, at the same time, so that sign-out waits once.
    await Promise.all([
      PushNotification.unregisterDevice(!!auth.currentUser),
      ...(isByPerson ? [WatchBridge.markSignOut(), WatchBridge.unlink()] : []),
    ]);
    try {
      await fbSignOut(auth);
    } catch (error) {
      if (isByPerson) {
        WatchBridge.cancelSignOut();
      }
      throw error;
    }
    Subscriptions.forget();
  } catch (error) {
    ErrorUtils.raiseAppError(ERRORS.AUTH.SIGN_OUT_FAILED, error);
  }
}

export {
  checkIfActionIsAllowed,
  setHasCheckedAutoLogin,
  cleanupSession,
  signOut,
  clearSignInData,
};
