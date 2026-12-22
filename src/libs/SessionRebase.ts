import mapValues from 'lodash/mapValues';
import omitBy from 'lodash/omitBy';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Putting a pending write's version of a session back on top of a read's
 * answer (`Request.rebaseData`) without its photos going back in time.
 *
 * A whole-session save replaces the cached session with the copy taken when it
 * was saved. That copy is right about everything but `photos`, which change on
 * a path of their own while the save waits: an upload that finishes adds one to
 * the cached session, and `deleteSessionPhoto` takes one off.
 *
 * A photo's removal is a pending write too. It is taken out of the answer
 * instead of going on top of it (`withoutRemovedPhotos`).
 */

/** What a merge into `CACHED_DRINKING_SESSIONS` holds. `null` removes. */
type SessionsPatch = Record<
  UserID,
  Record<DrinkingSessionId, Partial<DrinkingSession> | null> | null
>;

let sessionsByUser: UserDrinkingSessionsList = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
  callback: value => {
    sessionsByUser = value ?? {};
  },
});

/**
 * `session` with the photo records of `cached`, the same session as the cached
 * snapshot holds it. A session the snapshot doesn't hold keeps its own.
 */
function withPhotosOf(
  cached: DrinkingSession | undefined,
  session: DrinkingSession,
): DrinkingSession {
  if (!cached) {
    return session;
  }
  const withPhotos: DrinkingSession = {...session};
  if (cached.photos) {
    withPhotos.photos = cached.photos;
  } else {
    delete withPhotos.photos;
  }
  return withPhotos;
}

/** What `rebaseData` says about sessions, in order. */
function getSessionsPatches(
  rebaseData: OnyxUpdate[],
): Array<SessionsPatch | null> {
  return rebaseData
    .filter(update => update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS)
    .map(update => update.value as SessionsPatch | null);
}

/** Whether a patch of a session holds anything besides its photos. */
function holdsMoreThanPhotos(session: Partial<DrinkingSession>): boolean {
  return Object.keys(session).some(field => field !== 'photos');
}

/**
 * `onyxData` without the photos that `rebaseData` removes (sets to `null`).
 *
 * The removal can't be merged on top of the answer like other rebase data. After
 * a full snapshot it would reach memory but not the storage on iOS and Android,
 * where Onyx stores what follows a `null` as it was in that one update. And a
 * session the snapshot no longer holds would come back as nothing but `photos`.
 */
function withoutRemovedPhotos(
  onyxData: OnyxUpdate[],
  rebaseData: OnyxUpdate[],
): OnyxUpdate[] {
  const patches = getSessionsPatches(rebaseData);
  return onyxData.map(update => {
    if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS || !update.value) {
      return update;
    }
    const value = mapValues(
      update.value as SessionsPatch,
      (sessions, userID) =>
        sessions &&
        mapValues(sessions, (session, sessionId) =>
          session?.photos
            ? {
                ...session,
                photos: omitBy(session.photos, (_photo, photoId) =>
                  patches.some(
                    patch =>
                      patch?.[userID]?.[sessionId]?.photos?.[photoId] === null,
                  ),
                ),
              }
            : session,
        ),
    );
    return {...update, value} as OnyxUpdate;
  });
}

/**
 * Whether `onyxData` says anything about the session besides its photos, and so
 * could undo a write to it.
 */
function changesMoreThanPhotos(
  onyxData: OnyxUpdate[],
  userID: UserID,
  sessionId: DrinkingSessionId,
): boolean {
  return onyxData.some(update => {
    if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS) {
      return false;
    }
    if (update.onyxMethod !== Onyx.METHOD.MERGE || !update.value) {
      return true;
    }
    const sessions = (update.value as SessionsPatch)[userID];
    const session = sessions ? sessions[sessionId] : sessions;
    if (!session) {
      return session === null;
    }
    return holdsMoreThanPhotos(session);
  });
}

/**
 * One pending write's rebase data, as it goes on top of `onyxData`:
 *
 * - A write that deletes the session always does.
 * - One that only removes a photo never does (`withoutRemovedPhotos`).
 * - Any other is left out when the answer doesn't mention the session or only
 *   changes its photos, as the answer to a finished upload does. Such an answer
 *   can't undo the write.
 * - A session that replaces the cached one (a `null`, then the session) takes
 *   the photos this device holds right now.
 */
function getSessionRebaseUpdates(
  rebaseData: OnyxUpdate[],
  onyxData: OnyxUpdate[],
): OnyxUpdate[] {
  const patches = getSessionsPatches(rebaseData);

  const rebaseSession = (
    userID: UserID,
    sessionId: DrinkingSessionId,
    session: Partial<DrinkingSession> | null,
  ): Partial<DrinkingSession> | null | undefined => {
    const versions = patches.map(patch => patch?.[userID]?.[sessionId]);
    if (!versions.some(Boolean)) {
      return session;
    }
    if (
      (session && !holdsMoreThanPhotos(session)) ||
      !changesMoreThanPhotos(onyxData, userID, sessionId)
    ) {
      return undefined;
    }
    return session && versions.includes(null)
      ? withPhotosOf(
          sessionsByUser[userID]?.[sessionId],
          session as DrinkingSession,
        )
      : session;
  };

  return rebaseData.flatMap(update => {
    if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS || !update.value) {
      return [update];
    }
    const value: SessionsPatch = {};
    Object.entries(update.value as SessionsPatch).forEach(
      ([userID, sessions]) => {
        Object.entries(sessions ?? {}).forEach(([sessionId, session]) => {
          const rebased = rebaseSession(userID, sessionId, session);
          if (rebased !== undefined) {
            value[userID] = {...value[userID], [sessionId]: rebased};
          }
        });
      },
    );
    return Object.keys(value).length > 0
      ? [{...update, value} as OnyxUpdate]
      : [];
  });
}

export {getSessionRebaseUpdates, withoutRemovedPhotos, withPhotosOf};
