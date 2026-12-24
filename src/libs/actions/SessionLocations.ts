import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import * as ErrorUtils from '@libs/ErrorUtils';
import {getSessionEntries} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinksTimestamp,
  PrivacyActionState,
} from '@src/types/onyx';
import checkPermission from '@libs/Permissions/checkPermission';
import getCurrentLocation from '@libs/getCurrentLocation';

/**
 * Session-location writes, cut over from direct Firebase RTDB writes to
 * kiroku-api `API.write` calls. Authority is server-side (the caller's Firebase
 * ID token), so callers pass only the sessionId/timestamp; the owner's uid is
 * derived server-side. Optimistic Onyx data mirrors each endpoint's `onyxData`
 * so the inline response is idempotent.
 *
 * The Firebase READ listener that hydrates `sessionLocations_*` is intentionally
 * left in place and coexists with these writes until the read cutover (#809).
 *
 * NOTE: the `sessionLocations_*` Onyx caches are not consumed by any UI yet
 * (capture is the only producer in v1). `purgeAll` deletes the Firebase subtree
 * authoritatively and the server intentionally emits no `onyxData`; stale Onyx
 * entries are inert until the app restarts. When the map / pin view ships, the
 * purge path must also invalidate every matching Onyx key so the UI doesn't
 * render purged pins.
 */

/** A drink logged this recently was had where the user is now. */
const JUST_LOGGED_MS = 5 * 60_000;

const onyxKeyForSession = (sessionId: DrinkingSessionId) =>
  `${ONYXKEYS.COLLECTION.SESSION_LOCATIONS}${sessionId}` as const;

function getCurrentUserID(): string | undefined {
  return getFirebaseAuth().currentUser?.uid ?? undefined;
}

/**
 * Fire-and-forget: try to capture the device's current GPS fix and attach it
 * to the given (sessionId, timestamp). No-ops silently when the user isn't
 * signed in, when location permission isn't granted (don't re-prompt
 * mid-session), or when the GPS lookup fails or times out. Never throws —
 * capture must never break the drink-add UX.
 *
 * The caller is responsible for gating on the in-app preference
 * (track_location_during_sessions) and on session.ongoing === true.
 */
async function captureForTimestamp(
  sessionId: DrinkingSessionId,
  timestamp: DrinksTimestamp,
): Promise<void> {
  const userID = getCurrentUserID();
  if (!userID) {
    return;
  }
  try {
    const allowed = await checkPermission('location');
    if (!allowed) {
      return;
    }
    const location = await getCurrentLocation();
    // The fix can take seconds, and the queue sends as whoever is signed in by
    // then.
    if (!location || getCurrentUserID() !== userID) {
      return;
    }
    const optimisticData: OnyxUpdate[] = [
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: onyxKeyForSession(sessionId),
        value: {[timestamp]: location},
      },
    ];
    API.write(
      WRITE_COMMANDS.CAPTURE_SESSION_LOCATION,
      {sessionId, timestamp, location},
      {optimisticData},
    );
  } catch {
    // Silent — location capture is best-effort.
  }
}

/**
 * Tag the drinks the user logged in a live session just before they allowed
 * it. A drink added from Home opens the session, so it is there before the
 * session screen can ask, and nothing would go back for it.
 *
 * Only the last few minutes count: the location is the one of now, and an
 * older drink may have been had somewhere else. The caller gates on the user
 * having just turned tagging on.
 */
function captureForJustLogged(session: DrinkingSession | undefined): void {
  const userID = getCurrentUserID();
  const sessionId = session?.id;
  if (!userID || !sessionId || session.ongoing !== true) {
    return;
  }
  const since = Date.now() - JUST_LOGGED_MS;
  // A round is several drinks at one time, and a location belongs to a time.
  const timestamps = new Set(
    getSessionEntries(session, userID)
      .filter(entry => entry.author_uid === userID && entry.ts >= since)
      .map(entry => entry.ts),
  );
  timestamps.forEach(timestamp => {
    captureForTimestamp(sessionId, timestamp).catch(() => {});
  });
}

/** `merge privacyMetadata { locationPurge: state }` */
function purgeState(state: PrivacyActionState): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.PRIVACY_METADATA,
    value: {locationPurge: state},
  };
}

/**
 * Privacy action: wipe ALL session locations the user has ever recorded
 * across all sessions. Sessions themselves are untouched. Used by the
 * "Clear location history" settings entry.
 *
 * Firebase is authoritative and the server emits no `onyxData` — see the file
 * header for why we intentionally do not invalidate the Onyx caches here in v1.
 * `PRIVACY_METADATA` says whether the write is pending, done or refused, so the
 * screen never claims the history is gone before the server has said so.
 */
function purgeAll() {
  if (!getCurrentUserID()) {
    return;
  }
  const optimisticData = [
    purgeState({
      pendingAction: CONST.RED_BRICK_ROAD_PENDING_ACTION.UPDATE,
      errors: null,
      isConfirmed: null,
    }),
  ];
  const successData = [purgeState({pendingAction: null, isConfirmed: true})];
  const failureData = [
    purgeState({
      pendingAction: null,
      errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
        'privacyScreen.clearLocationHistory.error',
      ),
    }),
  ];
  API.write(
    WRITE_COMMANDS.PURGE_SESSION_LOCATIONS,
    {},
    {optimisticData, successData, failureData},
  );
}

/** Stop saying the history was cleared, once the user has had a chance to see it. */
function forgetPurgeConfirmation() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {locationPurge: {isConfirmed: null}});
}

function clearPurgeError() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {locationPurge: {errors: null}});
}

export {
  captureForTimestamp,
  captureForJustLogged,
  purgeAll,
  forgetPurgeConfirmation,
  clearPurgeError,
};
