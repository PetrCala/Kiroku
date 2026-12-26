import type {FriendRequestList, FriendRequestStatus} from '@src/types/onyx';
import type {FriendActionMetadata} from '@src/types/onyx/FriendsMetadata';
import type {UserArray, UserList} from '@src/types/onyx/OnyxCommon';
import CONST from '@src/CONST';
import {isEmptyArray, isEmptyObject} from '@src/types/utils/EmptyObject';
import {filterBlockedUsers} from '@libs/BlockUtils';

/**
 * Returns an array of common friends between two users.
 * @param user1Friends - The friends data of user 1.
 * @param user2Friends - The friends data of user 2.
 * @param blockedList - The signed-in user's outbound block list. When provided,
 *   any user the signed-in user has blocked is excluded from the result, so a
 *   blocked user is never surfaced even if a cached friend list still references
 *   them (defense-in-depth; the server already severs blocked friendships).
 * @returns An array of common friends.
 */
function getCommonFriends(
  user1FriendIds: UserArray,
  user2FriendIds: UserArray,
  blockedList?: UserList,
): UserArray {
  let commonFriends: UserArray = [];
  if (isEmptyArray(user1FriendIds) && isEmptyArray(user2FriendIds)) {
    return commonFriends;
  }
  commonFriends = user2FriendIds.filter(friendId =>
    user1FriendIds.includes(friendId),
  );
  return filterBlockedUsers(commonFriends, blockedList);
}

/**
 * Calculates the number of common friends between two users.
 * @param user1Friends - The friends of user 1.
 * @param user2Friends - The friends of user 2.
 * @param blockedList - The signed-in user's outbound block list; blocked users
 *   are excluded from the count (see {@link getCommonFriends}).
 * @returns The number of common friends.
 */
function getCommonFriendsCount(
  user1FriendIds: UserArray,
  user2FriendIds: UserArray,
  blockedList?: UserList,
): number {
  return getCommonFriends(user1FriendIds, user2FriendIds, blockedList).length;
}

/**
 * Calculates the count of friend requests with a specific status.
 *
 * @param friendRequests - The friend requests object.
 * @param requestStatus - The status of the friend requests to count.
 * @returns The count of friend requests with the specified status.
 */
const getFriendRequestsCount = (
  friendRequests: FriendRequestList | undefined,
  requestStatus: FriendRequestStatus,
): number => {
  if (!friendRequests) {
    return 0;
  }

  return Object.keys(friendRequests).reduce((acc, requestId) => {
    return acc + (friendRequests[requestId] === requestStatus ? 1 : 0);
  }, 0);
};

const getReceivedRequestsCount = (
  friendRequests: FriendRequestList | undefined,
): number => {
  const status: FriendRequestStatus = CONST.FRIEND_REQUEST_STATUS.RECEIVED;
  return getFriendRequestsCount(friendRequests, status);
};

const getSentRequestsCount = (
  friendRequests: FriendRequestList | undefined,
): number => {
  const status: FriendRequestStatus = CONST.FRIEND_REQUEST_STATUS.SENT;
  return getFriendRequestsCount(friendRequests, status);
};

/**
 * Whether a friend request never got there. The error of a cancelled request
 * that the server refused is kept in the same place, and that one was sent.
 */
function hasRequestFailed(metadata: FriendActionMetadata | undefined): boolean {
  return (
    metadata?.pendingAction === CONST.RED_BRICK_ROAD_PENDING_ACTION.ADD &&
    !isEmptyObject(metadata.errors)
  );
}

export {
  getCommonFriends,
  getCommonFriendsCount,
  getFriendRequestsCount,
  getReceivedRequestsCount,
  getSentRequestsCount,
  hasRequestFailed,
};
