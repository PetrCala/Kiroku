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
 *
 * Neither goes for a session the same updates have just cleared away: what they
 * say of it then is all there will be, and a session without its start crashes
 * whatever shows it.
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

/** All that a change from others ever says (kiroku-api, `sessionEcho`). */
const CHANGE_FIELDS = ['start_time', 'ongoing', 'entries', 'joined_id'];

/**
 * Whether this is all of the session. It has its start then, and something no
 * change from others brings: nearly always its end, but old ones can lack that.
 */
function isWhole(change: SessionChange | undefined): boolean {
  return (
    change?.start_time !== undefined &&
    Object.keys(change).some(field => !CHANGE_FIELDS.includes(field))
  );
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
  if (change?.start_time === undefined || change.ongoing === undefined) {
    return change;
  }
  const rest = {...change};
  delete rest.start_time;
  delete rest.ongoing;
  return rest;
}

/** Which sessions updates have cleared away, for what follows to replace. */
type ClearedSessions = {
  /** Take note of what one more of them clears */
  note: (update: OnyxUpdate) => void;

  /** Whether the session is one of them */
  has: (userID: UserID, sessionId: DrinkingSessionId) => boolean;
};

function trackClearedSessions(): ClearedSessions {
  let areAllCleared = false;
  const users = new Set<UserID>();
  const sessions = new Set<string>();
  return {
    note: update => {
      if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS) {
        return;
      }
      const patch = getSessionsPatch(update);
      // Set as a whole, or merged with nothing.
      areAllCleared = areAllCleared || !patch;
      Object.entries(patch ?? {}).forEach(([userID, changes]) => {
        if (!changes) {
          users.add(userID);
          return;
        }
        Object.entries(changes)
          .filter(([, change]) => !change)
          .forEach(([sessionId]) => sessions.add(`${userID}/${sessionId}`));
      });
    },
    has: (userID, sessionId) =>
      areAllCleared ||
      users.has(userID) ||
      sessions.has(`${userID}/${sessionId}`),
  };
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
  const cleared = trackClearedSessions();
  const replaced = new Set<string>();

  /** What is applied of one change. Nothing when that's `undefined`. */
  const getApplied = (
    userID: UserID,
    sessionId: DrinkingSessionId,
    change: SessionChange,
  ): SessionChange | undefined => {
    if (!change || isWhole(change)) {
      return change;
    }
    const isCleared = cleared.has(userID, sessionId);
    if (isCleared && change.start_time !== undefined) {
      replaced.add(`${userID}/${sessionId}`);
      return change;
    }
    if (!isCleared && sessionsByUser[userID]?.[sessionId]) {
      return withoutSessionState(change);
    }
    return replaced.has(`${userID}/${sessionId}`) ||
      bringsSession(updates, userID, sessionId) ||
      isOnItsWay(userID, sessionId)
      ? change
      : undefined;
  };

  return updates.flatMap(update => {
    cleared.note(update);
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
        const appliedChange = getApplied(userID, sessionId, change);
        isChanged = isChanged || appliedChange !== change;
        if (appliedChange !== undefined) {
          kept[sessionId] = appliedChange;
        }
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
