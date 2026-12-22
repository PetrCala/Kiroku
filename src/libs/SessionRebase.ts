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
    return Object.keys(session).some(field => field !== 'photos');
  });
}

/**
 * One pending write's rebase data, as it goes on top of `onyxData`:
 *
 * - A write that deletes the session always does.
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
  const patches = rebaseData
    .filter(update => update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS)
    .map(update => update.value as SessionsPatch | null);

  const rebaseSession = (
    userID: UserID,
    sessionId: DrinkingSessionId,
    session: Partial<DrinkingSession> | null,
  ): Partial<DrinkingSession> | null | undefined => {
    const versions = patches.map(patch => patch?.[userID]?.[sessionId]);
    if (!versions.some(Boolean)) {
      return session;
    }
    if (!changesMoreThanPhotos(onyxData, userID, sessionId)) {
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

export {getSessionRebaseUpdates, withPhotosOf};
