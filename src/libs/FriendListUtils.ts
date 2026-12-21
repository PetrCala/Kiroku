import {formatDistanceToNowStrict} from 'date-fns';
import {cs} from 'date-fns/locale/cs';
import {enUS} from 'date-fns/locale/en-US';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import CONST from '@src/CONST';
import type {UserStatus, UserStatusList} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';
import type Locale from '@src/types/onyx/Locale';

/**
 * Helpers for the Friends tab's one list: who goes in "Drinking now", what a
 * row says about a friend's last session, and which friend's row carries a
 * Join button. Pure, so the list and the row stay thin.
 */

/** The two sections of the friend list, each in the order it was given. */
type FriendSections = {
  /** Friends in a live session right now. */
  live: UserArray;

  /** Everyone else. */
  rest: UserArray;
};

/**
 * Whether a friend is in a live session: their latest session is ongoing and
 * has not run past the expiry. A friend who hides their data has no status,
 * so they are never live here.
 */
function isFriendLive(userStatus: UserStatus | undefined): boolean {
  const latestSession = userStatus?.latest_session;
  return !!latestSession?.ongoing && !DSUtils.sessionIsExpired(latestSession);
}

/**
 * Splits friends into the live section and the rest. Both keep the order of
 * `userIDs`, so a list ordered once per visit stays in that order inside each
 * section.
 */
function splitLiveFriends(
  userIDs: UserArray,
  userStatusList: UserStatusList,
): FriendSections {
  const live: UserArray = [];
  const rest: UserArray = [];
  for (const userID of userIDs) {
    if (isFriendLive(userStatusList[userID])) {
      live.push(userID);
    } else {
      rest.push(userID);
    }
  }
  return {live, rest};
}

/**
 * Moves the friends in `firstIDs` to the front, keeping the order of both
 * groups otherwise.
 */
function moveToFront(userIDs: UserArray, firstIDs: Set<UserID>): UserArray {
  if (firstIDs.size === 0) {
    return userIDs;
  }
  return [
    ...userIDs.filter(userID => firstIDs.has(userID)),
    ...userIDs.filter(userID => !firstIDs.has(userID)),
  ];
}

/**
 * The pending invite to show on each inviter's row. `invites` come newest
 * first, so someone who sent two keeps their newest.
 */
function getInvitesByInviter(
  invites: PendingSessionInvite[],
): Record<UserID, PendingSessionInvite> {
  const byInviter: Record<UserID, PendingSessionInvite> = {};
  for (const invite of invites) {
    if (!byInviter[invite.invited_by]) {
      byInviter[invite.invited_by] = invite;
    }
  }
  return byInviter;
}

/**
 * How long ago a session ended, in the reader's language and with the right
 * case for it: "3 days ago", "před 3 dny".
 */
function getSessionAge(endTime: number, locale: Locale): string {
  // A clock a little ahead on the device that ended the session must not
  // read as "in 5 seconds".
  return formatDistanceToNowStrict(Math.min(endTime, Date.now()), {
    addSuffix: true,
    locale: locale === CONST.LOCALES.CS_CZ ? cs : enUS,
  });
}

export {
  getInvitesByInviter,
  getSessionAge,
  isFriendLive,
  moveToFront,
  splitLiveFriends,
};
export type {FriendSections};
