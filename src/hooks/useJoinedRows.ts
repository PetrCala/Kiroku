import {useMemo, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {filterBlockedUsers} from '@libs/BlockUtils';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import {getJoinedMemberName, getJoinedPeople} from '@libs/JoinedSessionUtils';
import {getFriendFeedItems, getJoinedParts} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedSessionId} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useJoinedSession from './useJoinedSession';
import useLocalize from './useLocalize';
import useNetwork from './useNetwork';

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

  /** Set when the numbers aren't known to be current: when they were */
  asOf?: Timestamp;
};

const NOBODY: JoinedRows = {rows: []};

/**
 * Everybody else in a link with their session, for the rows with their running
 * numbers (docs/joined-sessions.md, 7.1), from what this device holds. Who is
 * there and whether they're still out is the link's to say, and the numbers come
 * from `joinedEntries_`, which `useOpenJoinedEntries` or the page reads and
 * pushes then keep current.
 *
 * Offline, and until the first read after that, the numbers are the last known
 * ones and `asOf` says how old they are. Those that don't say are left out, or
 * they'd look current.
 */
function useJoinedRows(joinedID: JoinedSessionId | undefined): JoinedRows {
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {friends, blocked} = useCurrentUserData();
  // Nothing with joined sessions off, or for a link the user isn't in.
  const joined = useJoinedSession(joinedID);
  const [read] = useOnyx(
    `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${joinedID ?? 'none'}`,
  );
  const isReadCurrent = useSyncExternalStore(JoinedEntriesReads.subscribe, () =>
    JoinedEntriesReads.isCurrent(joinedID),
  );
  const isCurrent = isReadCurrent && !isOffline;

  return useMemo(() => {
    if (!joinedID || !joined) {
      return NOBODY;
    }
    const asOf = isCurrent ? undefined : read?.as_of;
    const friendIDs = filterBlockedUsers(Object.keys(friends ?? {}), blocked);
    const isAgeKnown = isCurrent || asOf !== undefined;
    const items = getJoinedParts(
      joinedID,
      undefined,
      getFriendFeedItems(isAgeKnown ? read : undefined, friendIDs).map(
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
    return {rows, ...(asOf !== undefined && {asOf})};
  }, [joinedID, joined, read, isCurrent, friends, blocked, userID, translate]);
}

export default useJoinedRows;
export type {JoinedRow, JoinedRows};
