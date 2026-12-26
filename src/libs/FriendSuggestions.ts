import {isBlocked} from '@libs/BlockUtils';
import CONST from '@src/CONST';
import type {
  FriendSuggestion,
  FriendSuggestions,
  UserData,
  UserDataList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** One card of the row. */
type SuggestedPerson = {
  userID: UserID;
  name: string;
  photoUrl: string | undefined;

  /** How many friends the two share */
  friendCount: number;

  /** Up to three of them, the strongest link first */
  friendIDs: UserID[];

  /** Their names, as far as they're known here */
  friendNames: string[];

  /** Asked from the row already. The card says so, and stays */
  isAsked: boolean;

  /** What all this comes from, as it's stored */
  suggestion: FriendSuggestion;
};

function getDisplayName(
  userID: UserID,
  userDataList: UserDataList | undefined,
): string {
  return userDataList?.[userID]?.profile?.display_name?.trim() ?? '';
}

/**
 * Whether somebody the server suggested is still to be shown. Its answer is up
 * to a day old, and may have been put together before a request still waiting in
 * the queue reached it.
 */
function isStillSuggested(
  userID: UserID,
  suggestion: FriendSuggestion,
  user: UserData,
): boolean {
  if (user.friends?.[userID] || isBlocked(user.blocked, userID)) {
    return false;
  }
  const request = user.friend_requests?.[userID];
  // Asked from the row, so the card stays where it is and says so.
  return (
    !request ||
    (request === CONST.FRIEND_REQUEST_STATUS.SENT && !!suggestion.is_asked)
  );
}

/**
 * The server's order. Somebody asked while an answer was on its way still has
 * the rank from the one before, and stays ahead of whoever has it now: their
 * card isn't to move.
 */
function compareSuggestions(a: FriendSuggestion, b: FriendSuggestion): number {
  return a.rank - b.rank || Number(!!b.is_asked) - Number(!!a.is_asked);
}

/**
 * The people in the row, best guess first (docs/friend-suggestions.md, 7).
 * Nobody while the row is hidden or switched off, and nobody without a name: a
 * card has to say who it is.
 */
function getSuggestedPeople(
  suggestions: FriendSuggestions | undefined,
  currentUserID: UserID,
  userDataList: UserDataList | undefined,
): SuggestedPerson[] {
  const user = userDataList?.[currentUserID];
  if (!user || suggestions?.is_off || suggestions?.snoozed_until) {
    return [];
  }
  return Object.entries(suggestions?.items ?? {})
    .filter(
      ([userID, suggestion]) =>
        userID !== currentUserID &&
        suggestion.mutual_friend_count > 0 &&
        isStillSuggested(userID, suggestion, user) &&
        getDisplayName(userID, userDataList) !== '',
    )
    .sort(([, a], [, b]) => compareSuggestions(a, b))
    .map(([userID, suggestion]) => {
      // Not somebody who has stopped being a friend since.
      const friendIDs = (suggestion.mutual_friend_ids ?? []).filter(
        friendID => user.friends?.[friendID],
      );
      return {
        userID,
        name: getDisplayName(userID, userDataList),
        photoUrl: userDataList?.[userID]?.profile?.photo_url,
        friendCount: suggestion.mutual_friend_count,
        friendIDs,
        friendNames: friendIDs
          .map(friendID => getDisplayName(friendID, userDataList))
          .filter(name => name !== ''),
        isAsked: !!user.friend_requests?.[userID],
        suggestion,
      };
    });
}

export default getSuggestedPeople;
export type {SuggestedPerson};
