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
 * What the server sends when somebody else changes the user's session: a drink
 * from their round goes into it, or is taken out again, or it's linked to
 * theirs. That is the change alone, with the session's start and whether it's
 * running next to it, so a reader that knows no better has something to go by.
 *
 * Two things in it are not to be taken at their word:
 *
 * - When the session isn't on this device, because it's older than what was
 *   read, the change would become all there is of it: one drink, no end, no
 *   time zone. So it's left out. The session comes whole once it's read.
 * - When it is, its start and whether it's running are what the server knew a
 *   moment ago. The user may have ended it since, or moved its start, with that
 *   still on its way. So those two are left out, and the change goes in.
 */

/** What a merge into `CACHED_DRINKING_SESSIONS` says of one session. */
type SessionChange = Partial<DrinkingSession> | null;

/** What a merge into `CACHED_DRINKING_SESSIONS` holds. `null` removes. */
type SessionsPatch = Record<
  UserID,
  Record<DrinkingSessionId, SessionChange> | null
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

/** Whether this is all of the session. Every one the server sends has both. */
function isWhole(change: SessionChange | undefined): boolean {
  return change?.start_time !== undefined && change.end_time !== undefined;
}

/** Whether any of `updates` brings the session itself, not a change to it. */
function bringsSession(
  updates: readonly OnyxUpdate[],
  userID: UserID,
  sessionId: DrinkingSessionId,
): boolean {
  return updates.some(update =>
    isWhole(getSessionsPatch(update)?.[userID]?.[sessionId]),
  );
}

/** The change without the start and the state that came along to name it. */
function withoutSessionState(change: SessionChange): SessionChange {
  if (
    change?.start_time === undefined ||
    change.ongoing === undefined ||
    isWhole(change)
  ) {
    return change;
  }
  const rest = {...change};
  delete rest.start_time;
  delete rest.ongoing;
  return rest;
}

/**
 * `updates` as they're to be applied on this device: without the changes to
 * sessions that neither it holds nor the updates bring, and without what a
 * change says of a session it does hold beyond the change itself. The same
 * updates when there's nothing to leave out, and always while joined sessions
 * are off.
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
  return updates.flatMap(update => {
    const patch = getSessionsPatch(update);
    if (!patch) {
      return [update];
    }
    let isChanged = false;
    const applied = mapValues(patch, (sessions, userID) => {
      if (!sessions) {
        return sessions;
      }
      const kept: Record<DrinkingSessionId, SessionChange> = {};
      Object.entries(sessions).forEach(([sessionId, change]) => {
        if (!change || isWhole(change)) {
          kept[sessionId] = change;
          return;
        }
        if (sessionsByUser[userID]?.[sessionId]) {
          kept[sessionId] = withoutSessionState(change);
          isChanged = isChanged || kept[sessionId] !== change;
          return;
        }
        if (
          bringsSession(updates, userID, sessionId) ||
          isOnItsWay(userID, sessionId)
        ) {
          kept[sessionId] = change;
          return;
        }
        isChanged = true;
      });
      return kept;
    });
    if (!isChanged) {
      return [update];
    }
    // A user with an empty map reads as one whose sessions are loaded.
    const value = omitBy(
      applied,
      (sessions, userID) => isEmpty(sessions) && !isEmpty(patch[userID]),
    );
    return isEmpty(value) ? [] : [{...update, value} as OnyxUpdate];
  });
}

export {bringsSession, withoutSessionPieces};
