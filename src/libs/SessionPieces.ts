import isEmpty from 'lodash/isEmpty';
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
import {isJoinedSessionsEnabled} from './JoinedSessionUtils';

/**
 * Changes to sessions this device doesn't hold.
 *
 * Somebody else can change the user's own session: a drink from their round
 * goes into it, or is taken out again. They are told of the change alone. When
 * the session isn't on this device, because it's older than what was read,
 * the change would become all there is of it: a session with a drink and no
 * start. So it's left out. The session comes whole, with the change in it, once
 * it's read.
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

function getSessionsPatch(update: OnyxUpdate): SessionsPatch | undefined {
  return update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS &&
    update.onyxMethod === Onyx.METHOD.MERGE &&
    update.value
    ? (update.value as SessionsPatch)
    : undefined;
}

/** Whether any of `updates` brings the session itself, with its start. */
function bringsSession(
  updates: readonly OnyxUpdate[],
  userID: UserID,
  sessionId: DrinkingSessionId,
): boolean {
  return updates.some(
    update =>
      getSessionsPatch(update)?.[userID]?.[sessionId]?.start_time !== undefined,
  );
}

/**
 * `updates` without the changes to sessions that neither the device holds nor
 * the updates bring. The same updates when there are none of those, and always
 * while joined sessions are off.
 *
 * @param isOnItsWay Whether the session is in an answer that waits to be applied
 */
function withoutSessionPieces(
  updates: OnyxUpdate[],
  isOnItsWay: (userID: UserID, sessionId: DrinkingSessionId) => boolean,
): OnyxUpdate[] {
  if (!isJoinedSessionsEnabled()) {
    return updates;
  }
  const isPiece = (
    userID: UserID,
    sessionId: DrinkingSessionId,
    session: Partial<DrinkingSession> | null,
  ) =>
    !!session &&
    session.start_time === undefined &&
    !sessionsByUser[userID]?.[sessionId] &&
    !bringsSession(updates, userID, sessionId) &&
    !isOnItsWay(userID, sessionId);
  const hasPiece = updates.some(update =>
    Object.entries(getSessionsPatch(update) ?? {}).some(([userID, sessions]) =>
      Object.entries(sessions ?? {}).some(([sessionId, session]) =>
        isPiece(userID, sessionId, session),
      ),
    ),
  );
  if (!hasPiece) {
    return updates;
  }
  return updates.flatMap(update => {
    const patch = getSessionsPatch(update);
    if (!patch) {
      return [update];
    }
    const whole = mapValues(
      patch,
      (sessions, userID) =>
        sessions &&
        omitBy(sessions, (session, sessionId) =>
          isPiece(userID, sessionId, session),
        ),
    );
    // A user with an empty map reads as one whose sessions are loaded.
    const value = omitBy(
      whole,
      (sessions, userID) => isEmpty(sessions) && !isEmpty(patch[userID]),
    );
    return isEmpty(value) ? [] : [{...update, value} as OnyxUpdate];
  });
}

export {bringsSession, withoutSessionPieces};
