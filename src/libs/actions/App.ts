import type {
  KeyValueMapping,
  OnyxEntry,
  OnyxKey,
  OnyxMergeInput,
} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import * as API from '@libs/API';
import type {
  GetMissingOnyxMessagesParams,
  OpenAppParams,
  ReconnectAppParams,
} from '@libs/API/parameters';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import getCurrentUrl from '@libs/Navigation/currentUrl';
import * as SessionHistory from '@libs/SessionHistory';
import {getCalendarPosition} from '@libs/SessionsCalendarUtils';
import * as SessionWindow from '@libs/SessionWindow';
import Navigation from '@libs/Navigation/Navigation';
import setCalendarLocale from '@libs/setCalendarLocale';
import type CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Route} from '@src/ROUTES';
import type * as OnyxTypes from '@src/types/onyx';
import type {OnyxData} from '@src/types/onyx/Request';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';
import {parseISO} from 'date-fns';
import type {User} from 'firebase/auth';
import {updatePreferences} from './Preferences';
import {resolveDuplicationConflictAction} from './RequestConflictUtils';

type Locale = ValueOf<typeof CONST.LOCALES>;

let currentUserID: UserID | undefined;
Onyx.connect({
  key: ONYXKEYS.SESSION,
  callback: val => {
    currentUserID = val?.userID ?? undefined;
  },
});

let preferredLocale: string | undefined;
/** Settles once the stored language has been read, also when there is none. */
const preferredLocaleRead = new Promise<void>(resolve => {
  Onyx.connect({
    key: ONYXKEYS.NVP_PREFERRED_LOCALE,
    callback: val => {
      preferredLocale = val;
      resolve();
      if (!val) {
        return;
      }
      // react-native-calendars reads its day names from a global while rendering,
      // so it has to be set before a calendar mounts. An effect in the calendar
      // is too late: after a cold start the weekday row stayed in English.
      setCalendarLocale(val);
    },
  });
});

/**
 * The allowlist of Onyx keys that survive a sign-out. `Session.cleanupSession()`
 * calls `Onyx.clear(KEYS_TO_PRESERVE)`, which wipes EVERYTHING else — the model
 * is inverted on purpose: a newly added key is cleared-by-default, and only the
 * device-/build-level, non-sensitive keys below are kept. Anything carrying user
 * PII (location, private data incl. DOB, data-visibility, preferences, drinking
 * sessions/drinks/locations, admin feedback/bug lists, …) must NOT be added here.
 *
 * Deliberately NOT preserved — diverges from upstream Expensify, whose
 * `KEYS_TO_PRESERVE` keeps `SESSION`/`CREDENTIALS` because its auth gate reads
 * `SESSION.authToken`. Kiroku authenticates against Firebase
 * (`onAuthStateChanged` for the gate, `getIdToken()` for the API Bearer), so the
 * Onyx `SESSION`/`CREDENTIALS` keys are NOT the source of truth for auth — they
 * only hold the previous user's email/token, which is exactly the cross-account
 * leak we want gone. The next sign-in's `openApp` response repopulates `SESSION`.
 * `IS_LOADING_APP` is likewise cleared (not preserved) so a stale `false` can't
 * open the onboarding/terms readiness gates before the next bootstrap runs.
 */
const KEYS_TO_PRESERVE: OnyxKey[] = [
  // Device identity — documented to survive logout (see Device/generateDeviceID).
  ONYXKEYS.DEVICE_ID,
  // How far this store has been migrated (`migrateOnyx`). A schema number, not
  // account data: sign-out wipes the legacy shapes the migrations look for, so
  // clearing it would only make every post-sign-out launch re-walk the store
  // for nothing.
  ONYXKEYS.ONYX_SCHEMA_VERSION,
  // Connectivity drives the offline request queue + OfflineIndicator; its sole
  // writer (UserConnectionProvider) sits above AuthScreens and doesn't re-emit on
  // sign-out, so clearing it could strand the queue mid-transition.
  ONYXKEYS.NETWORK,
  // Visual/locale preferences are device-level: keep the login screen on the
  // user's theme and language instead of flashing back to the defaults.
  ONYXKEYS.PREFERRED_THEME,
  ONYXKEYS.NVP_PREFERRED_LOCALE,
  // Build-channel flag derived from the installed binary, not the account.
  ONYXKEYS.IS_BETA,
  // Device-level count of tip-jar tips given; cosmetic only (drives the
  // thank-you line on the Support screen) and carries no user data.
  ONYXKEYS.TIPS_GIVEN,
  // Its companion: the tip-jar card's first-open clock and impression count.
  // Same footing (device-level, cosmetic, no user data); clearing it on
  // sign-out would restart the 14-day clock and re-arm a dismissed card.
  ONYXKEYS.TIP_JAR_PROMPT,
  // When our own ads came up. Same footing again: clearing it would start the
  // quiet first week over, and bring back an ad that was just closed. What's in
  // it about a person goes in `cleanupSession`.
  ONYXKEYS.PLUS_NUDGES,
  // A test build's settings for Kiroku Plus: about the device in the tester's
  // hand, not the account. Production builds never read it.
  ONYXKEYS.PLUS_LAB,
  // How the size and strength bar on the session screen was left. A layout
  // choice with no user data, there again when the same person signs back in.
  ONYXKEYS.IS_SERVING_DETAILS_EXPANDED,
  // Rows or tiles for the drink buttons (docs/one-tap-logging.md). Another
  // layout choice with no user data.
  ONYXKEYS.DRINK_BUTTONS_LAYOUT,
  // "Replay sessions when I open them" (docs/session-replay.md, 3). A choice
  // about motion on this device with no user data, like the theme.
  ONYXKEYS.SESSION_REPLAY_AUTOPLAY,
  // The one key here about an account, on purpose: what somebody turned off in
  // nearby friends that the server hasn't confirmed. Sign-out drops the request
  // that says so, and without this their position would be shared again after
  // the next sign-in. By user id, with the ids of friends turned off; it goes
  // once the server has confirmed.
  ONYXKEYS.NEARBY_OWED_TURN_OFFS,
];

function setLocale(locale: Locale, isUserChange = true) {
  if (locale === preferredLocale) {
    return;
  }

  // Update the react-native-calendars global locale synchronously, before the
  // Onyx merge below triggers the locale-driven re-render. The library reads
  // its day-name row from this global at render time (not from a prop), so
  // setting it here means the calendar renders the new locale on the very next
  // render: no remount, no one-frame-stale flash. The Onyx subscription above
  // covers a locale that arrives without going through this action.
  setCalendarLocale(locale);

  // If user is not signed in, change just locally.
  if (!currentUserID) {
    Onyx.merge(ONYXKEYS.NVP_PREFERRED_LOCALE, locale);
    return;
  }

  // Persist through kiroku-api's preferences endpoint. Its optimistic data
  // also sets NVP_PREFERRED_LOCALE, so the UI switches language immediately.
  updatePreferences({locale}, {isUserChange});
}

/**
 * Set a language that nobody chose, such as the device's. It gives way to one
 * that is stored on this device, so it waits until that has been read.
 */
function setLocaleByDefault(locale: Locale): Promise<void> {
  return preferredLocaleRead.then(() => {
    if (preferredLocale) {
      return;
    }
    setLocale(locale, false);
  });
}

function setLocaleAndNavigate(locale: Locale) {
  setLocale(locale);
  Navigation.goBack();
}

/**
 * Returns the Onyx data that is used for both the OpenApp and ReconnectApp API commands.
 *
 * @param [isFullSync] whether the answer brings everything the server has by
 * now, not just a range of updates (`getMissingOnyxUpdates`)
 */
function getOnyxDataForOpenOrReconnect(
  isOpenApp = false,
  isFullSync = true,
): OnyxData {
  const defaultData = {
    optimisticData: [],
    finallyData: [],
    // The time of asking, not of the answer: the server may have put the answer
    // together any time in between (`ForegroundSync`).
    successData: isFullSync
      ? [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.SYNCED_AS_OF,
            value: Date.now(),
          },
        ]
      : [],
    // Possibly add data for sessions
  };
  if (!isOpenApp) {
    return defaultData;
  }
  return {
    optimisticData: [
      ...defaultData.optimisticData,
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.IS_LOADING_APP,
        value: true,
      },
    ],
    // `USER_DATA_HYDRATED` is set in `successData`, NOT `finallyData`, on
    // purpose: it is the readiness gates' positive proof that this session's
    // `app/open` actually delivered the user record. `finallyData` runs even
    // when the request is cancelled or fails fast (OpenApp is `canCancel`), so
    // pairing the flag with it would re-introduce the exact race we are closing
    // — the flag would flip true with no record in hand, and the onboarding
    // gate would then read a stale/persisted `USER_DATA_LIST` skeleton.
    successData: [
      ...defaultData.successData,
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.USER_DATA_HYDRATED,
        value: true,
      },
    ],
    finallyData: [
      ...defaultData.finallyData,
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.IS_LOADING_APP,
        value: false,
      },
    ],
  };
}

/**
 * A key's value as storage holds it. The one-off subscription waits for Onyx
 * to initialize and calls back even when nothing is stored.
 */
function readStored<TKey extends OnyxKey>(
  key: TKey,
): Promise<OnyxEntry<KeyValueMapping[TKey]>> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as OnyxEntry<KeyValueMapping[TKey]>);
      },
    });
  });
}

/**
 * Drop every floor in `SESSIONS_LOADED_FROM` that the stored history baseline
 * does not confirm, as a cold start finds the two on disk.
 *
 * A floor is written in the batch of its sessions, and storage does not write
 * a batch as one, so after a kill the floor can say more than the sessions
 * next to it hold. The screens read it as it is. The baseline's own floor is
 * lowered only once the sessions are stored, so a floor that agrees with it is
 * good (`SessionHistory`, "The floor across launches"). Any other is dropped,
 * a friend's included: a friend's window is read again on every visit.
 *
 * The two are read from storage first, so the drop lands a moment after the
 * launch began. It is a `null` merged in for each floor to drop, and never
 * the whole key written from what was read: a floor that app open has stored
 * in the meantime is not put back to an older one. At worst it is dropped
 * too, and the sessions below it are read again.
 */
function forgetUnconfirmedSessionFloors(): void {
  Promise.all([
    readStored(ONYXKEYS.SESSIONS_LOADED_FROM),
    readStored(ONYXKEYS.SESSIONS_HISTORY_BASELINE),
  ]).then(([floors, baseline]) => {
    const stored = floors ?? {};
    const confirmed = SessionHistory.getConfirmedFloors(
      stored,
      baseline ?? undefined,
    );
    const dropped = Object.keys(stored).filter(
      userID => !(userID in confirmed),
    );
    if (dropped.length === 0) {
      return;
    }
    Onyx.merge(
      ONYXKEYS.SESSIONS_LOADED_FROM,
      Object.fromEntries(dropped.map(userID => [userID, null])),
    );
  });
}

/**
 * Reset the per-session bootstrap signals on cold launch. Both keys are
 * persisted, so without this a value from a PREVIOUS session survives the
 * restart and the onboarding / terms readiness gates open before this launch's
 * `openApp` has even been dispatched — re-exposing the partial-hydration window
 * those gates exist to close:
 *   - `IS_LOADING_APP`: a stale `false` reads as "THIS session's bootstrap
 *     finished".
 *   - `USER_DATA_HYDRATED`: a stale `true` reads as "this session's app/open
 *     already delivered the user record", letting the gate act on a persisted
 *     `USER_DATA_LIST` skeleton (e.g. left behind when a force-quit skipped the
 *     sign-out `cleanupSession`).
 * Can't go in `initialKeyStates`: Onyx drops `null` defaults
 * (shouldRemoveNestedNulls), so the persisted value would survive hydration.
 * Called from `setup` before the React tree mounts. `QueuedOnyxUpdates` keeps
 * the answers an earlier run did not apply from setting these again.
 *
 * How far back the loaded sessions reach is in the same position: only this
 * launch's app open can say it again, so what the last run left is kept only
 * as far as the device can stand behind it (`forgetUnconfirmedSessionFloors`).
 *
 * So is the full-screen loading text (`setLoadingText`). Whatever set it clears
 * it when its work ends, but a run that stops first (the app killed, or the web
 * page reloaded, during "Ending your session...") leaves it stored, and on the
 * next launch it covers every screen with nothing left to clear it.
 *
 * And the API's "update required" answer: nothing else clears it for someone
 * who stays signed in, so stored it would hold back the updated app for good.
 * A build that is still too old gets the same answer again.
 *
 * And the time of the last sync (`SYNCED_AS_OF`), which says nothing about this
 * launch, and could seem to if the clock was set back since.
 */
function resetBootstrapStateForColdLaunch(): void {
  Onyx.merge(ONYXKEYS.IS_LOADING_APP, null);
  Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, false);
  Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null);
  Onyx.merge(ONYXKEYS.UPDATE_REQUIRED, null);
  Onyx.merge(ONYXKEYS.SYNCED_AS_OF, null);
  forgetUnconfirmedSessionFloors();
}

/**
 * Fetches data needed for app initialization
 */
function openApp() {
  // Window the sessions snapshot (RFC §10): the calendar and the feed widen
  // on demand from there, so app open stops shipping the whole history. Always
  // the boot window, however far back the device already holds sessions: when
  // the answer shows they are still current they stay where they are, and
  // otherwise they are read again behind it (`SessionHistory`).
  const params: OpenAppParams = {
    enablePriorityModeFilter: true,
    sessionsFrom: SessionWindow.getBootSessionsFrom(),
  };
  // One open at a time in the queue. An app launched offline queues its open
  // and cannot send it; without this, every further offline launch stacked
  // another, and the whole stack replayed on reconnection.
  API.write(
    WRITE_COMMANDS.OPEN_APP,
    params,
    getOnyxDataForOpenOrReconnect(true),
    {
      checkAndFixConflictingRequest: persistedRequests =>
        resolveDuplicationConflictAction(
          persistedRequests,
          request => request.command === WRITE_COMMANDS.OPEN_APP,
        ),
    },
  );
}

/**
 * Fetches data when the app reconnects to the network
 * @param [updateIDFrom] the ID of the Onyx update that we want to start fetching from
 */
function reconnectApp(updateIDFrom: OnyxEntry<number> = 0) {
  console.debug(
    `[OnyxUpdates] App reconnecting with updateIDFrom: ${updateIDFrom}`,
  );
  // A full re-baseline replaces the sessions snapshot, so ask for at least
  // what this device already holds (never shallower than the boot window).
  // Ignored by the server on an incremental catch-up.
  const sessionsFrom = SessionWindow.getSnapshotSessionsFrom(
    getFirebaseAuth().currentUser?.uid,
  );
  const params: ReconnectAppParams = {sessionsFrom};

  // Include the update IDs when reconnecting so that the server can send incremental updates if they are available.
  // Otherwise, a full set of app data will be returned.
  if (updateIDFrom) {
    params.updateIDFrom = updateIDFrom;
  }

  API.write(
    WRITE_COMMANDS.RECONNECT_APP,
    params,
    getOnyxDataForOpenOrReconnect(),
    {
      checkAndFixConflictingRequest: persistedRequests =>
        resolveDuplicationConflictAction(
          persistedRequests,
          request => request.command === WRITE_COMMANDS.RECONNECT_APP,
        ),
    },
  );
}

/**
 * Fetches data when the app will call reconnectApp without params for the last time. This is a separate function
 * because it will follow patterns that are not recommended so we can be sure we're not putting the app in a unusable
 * state because of race conditions between reconnectApp and other pusher updates being applied at the same time.
 */
function finalReconnectAppAfterActivatingReliableUpdates(): Promise<void | OnyxTypes.Response> {
  console.debug(`[OnyxUpdates] Executing last reconnect app with promise`);

  const sessionsFrom = SessionWindow.getSnapshotSessionsFrom(
    getFirebaseAuth().currentUser?.uid,
  );
  const params: ReconnectAppParams = {sessionsFrom};

  // It is SUPER BAD FORM to return promises from action methods.
  // DO NOT FOLLOW THIS PATTERN!!!!!
  // It was absolutely necessary in order to not break the app while migrating to the new reliable updates pattern.
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  return API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP,
    params,
    getOnyxDataForOpenOrReconnect(),
  );
}

/**
 * Fetches data when the client has discovered it missed some Onyx updates from the server
 * @param [updateIDFrom] the ID of the Onyx update that we want to start fetching from
 * @param [updateIDTo] the ID of the Onyx update that we want to fetch up to
 */
function getMissingOnyxUpdates(
  updateIDFrom = 0,
  updateIDTo: number | string = 0,
): Promise<void | OnyxTypes.Response> {
  console.debug(
    `[OnyxUpdates] Fetching missing updates updateIDFrom: ${updateIDFrom} and updateIDTo: ${updateIDTo}`,
  );

  const parameters: GetMissingOnyxMessagesParams = {
    updateIDFrom,
    updateIDTo,
  };

  // It is SUPER BAD FORM to return promises from action methods.
  // DO NOT FOLLOW THIS PATTERN!!!!!
  // It was absolutely necessary in order to block OnyxUpdates while fetching the missing updates from the server or else the udpates aren't applied in the proper order.
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  return API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
    parameters,
    getOnyxDataForOpenOrReconnect(false, false),
  );
}

/**
 * Runs when AuthScreens mounts. If the current URL has an `exitTo` param,
 * navigates there once the protected routes are ready.
 */
function setUpPoliciesAndNavigate(user: User | null) {
  const currentUrl = getCurrentUrl();
  if (!user || !currentUrl?.includes('exitTo')) {
    return;
  }

  const url = new URL(currentUrl);
  const exitTo = url.searchParams.get('exitTo') as Route | null;

  // A transition link carries the account it was minted for alongside the exitTo route. If that
  // account is not the one we are signed in as, the route belongs to the other user, so we skip it
  // here: this action runs again once that user is signed in. A link with no email param is for
  // whoever is signed in, so it goes through.
  const transitionEmail = url.searchParams.get('email');
  const isLoggingInAsNewUser =
    !!transitionEmail &&
    transitionEmail.toLowerCase() !== (user.email ?? '').toLowerCase();

  if (!isLoggingInAsNewUser && exitTo) {
    Navigation.waitForProtectedRoutes().then(() => {
      // We must call goBack() to remove the /transition route from history
      Navigation.goBack();
      Navigation.navigate(exitTo);
    });
  }
}

function updateLastRoute(screen: string) {
  Onyx.set(ONYXKEYS.LAST_ROUTE, screen);
}

async function setLoadingText(
  text: OnyxMergeInput<'appLoadingText'>,
): Promise<void> {
  await Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, text);
}

/** Record the day the viewer is currently looking at in `userID`'s enlarged
 *  calendar / day-overview scroll. Stored per viewed user so backing out to that
 *  user's profile (or home, for self) lands on the same date, while a different
 *  user's calendar is never repointed (Rule 2). Merge (not set) so other users'
 *  entries are preserved. */
function setLastViewedCalendarDate(userID: UserID, date: DateString) {
  Onyx.merge(ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE, {
    [userID]: getCalendarPosition(parseISO(date)),
  });
}

/** Clear `userID`'s consumed last-viewed date so subsequent focuses don't
 *  re-apply it (e.g. after manual month navigation on that user's calendar). The
 *  nested null deletes only that user's entry, leaving every other user's
 *  untouched. The cold-launch reset of the WHOLE map lives in
 *  `Calendar.resetCalendarStateForColdLaunch`. */
function clearLastViewedCalendarDate(userID: UserID) {
  Onyx.merge(ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE, {[userID]: null});
}

export {
  setLoadingText,
  setLastViewedCalendarDate,
  clearLastViewedCalendarDate,
  setLocale,
  setLocaleByDefault,
  setLocaleAndNavigate,
  setUpPoliciesAndNavigate,
  openApp,
  resetBootstrapStateForColdLaunch,
  reconnectApp,
  getMissingOnyxUpdates,
  finalReconnectAppAfterActivatingReliableUpdates,
  updateLastRoute,
  KEYS_TO_PRESERVE,
};
