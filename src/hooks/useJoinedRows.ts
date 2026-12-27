import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {getJoinedMemberName, getJoinedPeople} from '@libs/JoinedSessionUtils';
import {getFriendFeedItems, getJoinedParts} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedSessionId} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useJoinedEntriesAge from './useJoinedEntriesAge';
import useJoinedSession from './useJoinedSession';
import useLocalize from './useLocalize';

/** Somebody else whose session is in the link. */
type JoinedRow = {
  userID: UserID;
  name: string;
  photoURL?: string;

  /** Whether they're still out */
  isLive: boolean;

  /** When they ended theirs, if they have */
  endedAt?: Timestamp;

  /** Their session, only when the user may see it */
  item?: SessionFeedItem;
};

type JoinedRows = {
  /**
   * Everybody else in the link. Who is still out first, then who has ended;
   * within each in the feed's order, people without a number last. Never by
   * units.
   */
  rows: JoinedRow[];

  /**
   * Set when the numbers aren't known to be current: when they were, or `null`
   * when nobody knows, and then there are none.
   */
  asOf?: Timestamp | null;

  /** The same once it has to be said, see `useJoinedEntriesAge` */
  statedAsOf?: Timestamp | null;
};

const NOBODY: JoinedRows = {rows: []};

/**
 * Everybody else in a link with their session, for the rows with their running
 * numbers (docs/joined-sessions.md, 7.1), from what this device holds. Who is
 * there and whether they're still out is the link's to say, and the numbers come
 * from `joinedEntries_`, which `useOpenJoinedEntries` or the page reads and
 * pushes then keep current.
 *
 * Offline or after the app was in the background, and until the first read after
 * that, the numbers are the last known ones and `asOf` says how old they are.
 * Those that don't say are left out.
 */
function useJoinedRows(joinedID: JoinedSessionId | undefined): JoinedRows {
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {friends, blocked} = useCurrentUserData();
  // Nothing with joined sessions off, or for a link the user isn't in.
  const joined = useJoinedSession(joinedID);
  const [read] = useOnyx(
    `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${joinedID ?? 'none'}`,
  );
  const {asOf, statedAsOf} = useJoinedEntriesAge(joinedID);

  return useMemo(() => {
    if (!joinedID || !joined) {
      return NOBODY;
    }
    const friendIDs = filterBlockedUsers(Object.keys(friends ?? {}), blocked);
    const items = getJoinedParts(
      joinedID,
      undefined,
      getFriendFeedItems(asOf === null ? undefined : read, friendIDs).map(
        item => ({...item, joinedID}),
      ),
    );

    const rows = getJoinedPeople(joined)
      .filter(person => person.userID !== userID)
      .map(({userID: personID, member}): JoinedRow => {
        const photoURL = joined.member_profiles?.[personID]?.photo_url;
        const item = items.find(
          ({ownerID, sessionId}) =>
            ownerID === personID && sessionId === member.session_id,
        );
        return {
          userID: personID,
          name:
            getJoinedMemberName(joined, personID) ??
            translate('common.unknown'),
          isLive: !member.ended_at,
          ...(photoURL && {photoURL}),
          ...(member.ended_at && {endedAt: member.ended_at}),
          ...(item && {item}),
        };
      });
    const getPlace = ({item}: JoinedRow) =>
      item ? items.indexOf(item) : items.length;
    rows.sort(
      (a, b) =>
        Number(b.isLive) - Number(a.isLive) || getPlace(a) - getPlace(b),
    );
    return {
      rows,
      ...(asOf !== undefined && {asOf}),
      ...(statedAsOf !== undefined && {statedAsOf}),
    };
  }, [
    joinedID,
    joined,
    read,
    asOf,
    statedAsOf,
    friends,
    blocked,
    userID,
    translate,
  ]);
}

export default useJoinedRows;
export type {JoinedRow, JoinedRows};
