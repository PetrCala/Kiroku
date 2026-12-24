import type {UserID} from '@src/types/onyx/OnyxCommon';

/** What a read of somebody else's data was made for. */
type FriendRead = {
  /** Whose data it is */
  userID: UserID;

  /** Whether they're a friend: the server gives a friend more */
  isFriend: boolean;

  /** Counts up when the same data is asked for again */
  attempt: number;
};

type SettledFriendRead = FriendRead & {
  /** Whether the server answered. If not, the read failed or never went out. */
  isAnswered: boolean;
};

/**
 * How the latest read went, for the person as they are now: somebody who has
 * just become a friend is `reading` again, and so is a failed read that's being
 * repeated. An answer stands while it's refreshed. `failed` is a read without an
 * answer: it was refused, broke off, or was discarded offline.
 */
type FriendReadStatus = 'reading' | 'answered' | 'failed';

function getFriendReadStatus(
  settled: SettledFriendRead | null,
  {userID, isFriend, attempt}: FriendRead,
): FriendReadStatus {
  if (settled?.userID !== userID || settled.isFriend !== isFriend) {
    return 'reading';
  }
  if (settled.isAnswered) {
    return 'answered';
  }
  return settled.attempt === attempt ? 'failed' : 'reading';
}

export default getFriendReadStatus;
export type {FriendReadStatus, SettledFriendRead};
