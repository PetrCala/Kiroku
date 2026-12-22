import isPlainObject from 'lodash/isPlainObject';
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
 *
 * Where the answer replaces what is cached, as a full snapshot does, the write
 * goes into the answer's own copy instead of on top of it (`mergeOnTop`).
 */

/** What a merge into `CACHED_DRINKING_SESSIONS` holds. `null` removes. */
type SessionsPatch = Record<
  UserID,
  Record<DrinkingSessionId, Partial<DrinkingSession> | null> | null
>;

type Fields = Record<string, unknown>;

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

/** The sessions `update` merges, by user. `undefined` if it does anything else. */
function getMergedSessions(update: OnyxUpdate): SessionsPatch | undefined {
  return update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS &&
    update.onyxMethod === Onyx.METHOD.MERGE &&
    update.value
    ? (update.value as SessionsPatch)
    : undefined;
}

/** `target` with `patch` merged in the way Onyx does it: a `null` removes. */
function withPatch(target: unknown, patch: Fields): Fields {
  const base = isPlainObject(target) ? (target as Fields) : {};
  const changes = mapValues(
    omitBy(patch, value => value === undefined),
    (value, field) =>
      isPlainObject(value) ? withPatch(base[field], value as Fields) : value,
  );
  return omitBy({...base, ...changes}, value => value === null);
}

/** `update` with `session` as its copy of the session, or without one. */
function withSession(
  update: OnyxUpdate,
  userID: UserID,
  sessionId: DrinkingSessionId,
  session: Fields | undefined,
): OnyxUpdate {
  const users = getMergedSessions(update);
  const sessions = omitBy(
    {...users?.[userID], [sessionId]: session},
    value => value === undefined,
  );
  return {...update, value: {...users, [userID]: sessions}} as OnyxUpdate;
}

/**
 * Whether `updates` clear the session (a `null` for it, or for all of the
 * user's), and the index of the update whose object then takes its place.
 */
function findReplacement(
  updates: OnyxUpdate[],
  userID: UserID,
  sessionId: DrinkingSessionId,
): {isCleared: boolean; filledAt: number | undefined} {
  let isUserCleared = false;
  let isCleared = false;
  let filledAt: number | undefined;
  updates.forEach((update, index) => {
    const sessions = getMergedSessions(update)?.[userID];
    if (sessions === undefined) {
      return;
    }
    if (sessions === null) {
      isUserCleared = true;
      isCleared = true;
      filledAt = undefined;
    } else if (isUserCleared) {
      filledAt ??= index;
    } else if (sessions[sessionId] === null) {
      isCleared = true;
      filledAt = undefined;
    } else if (isCleared && sessions[sessionId]) {
      filledAt ??= index;
    }
  });
  return {isCleared, filledAt};
}

/**
 * `onyxData` with the sessions that a full snapshot leaves out and a pending
 * write changes in part (an op), as this device holds them. The write says
 * nothing but what it changed, so on its own it would leave a piece of a
 * session. The device's copy has the change in it.
 */
function withSessionsLeftOut(
  onyxData: OnyxUpdate[],
  rebaseData: OnyxUpdate[],
): OnyxUpdate[] {
  const updates = [...onyxData];
  getSessionsPatches(rebaseData).forEach(patch =>
    Object.entries(patch ?? {}).forEach(([userID, sessions]) =>
      Object.entries(sessions ?? {}).forEach(([sessionId, session]) => {
        const held = sessionsByUser[userID]?.[sessionId];
        const {filledAt} = findReplacement(updates, userID, sessionId);
        if (
          !held ||
          !session ||
          !holdsMoreThanPhotos(session) ||
          filledAt === undefined ||
          getMergedSessions(updates[filledAt])?.[userID]?.[sessionId]
        ) {
          return;
        }
        updates[filledAt] = withSession(
          updates[filledAt],
          userID,
          sessionId,
          held,
        );
      }),
    ),
  );
  return updates;
}

/**
 * `onyxData` with `rebaseUpdates` merged on top.
 *
 * Where a session was cleared and then filled again, the merge goes into the
 * object that filled it, not after it. iOS and Android store an object that
 * follows a `null` as it was in that one update, so what a later update of the
 * same batch merges into it would reach memory but not storage. And a `null`
 * inside such an object, followed by the session, would leave Onyx's own mark
 * for a replaced object on the cached session.
 */
function mergeOnTop(
  onyxData: OnyxUpdate[],
  rebaseUpdates: OnyxUpdate[],
): OnyxUpdate[] {
  const updates = [...onyxData];
  rebaseUpdates.forEach(rebaseUpdate => {
    const value = getMergedSessions(rebaseUpdate);
    if (!value) {
      updates.push(rebaseUpdate);
      return;
    }
    Object.entries(value).forEach(([userID, sessions]) =>
      Object.entries(sessions ?? {}).forEach(([sessionId, session]) => {
        const {isCleared, filledAt} = findReplacement(
          updates,
          userID,
          sessionId,
        );
        if (!isCleared) {
          updates.push({
            ...rebaseUpdate,
            value: {[userID]: {[sessionId]: session}},
          } as OnyxUpdate);
          return;
        }
        const filled =
          filledAt === undefined
            ? undefined
            : getMergedSessions(updates[filledAt])?.[userID]?.[sessionId];
        const merged = session ? withPatch(filled, session) : undefined;
        if (filledAt !== undefined) {
          updates[filledAt] = withSession(
            updates[filledAt],
            userID,
            sessionId,
            merged,
          );
        } else if (merged) {
          // The first to fill it.
          updates.push({
            ...rebaseUpdate,
            value: {[userID]: {[sessionId]: merged}},
          } as OnyxUpdate);
        }
      }),
    );
  });
  return updates;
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

export {
  getSessionRebaseUpdates,
  mergeOnTop,
  withoutRemovedPhotos,
  withPhotosOf,
  withSessionsLeftOut,
};
