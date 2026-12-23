import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useState} from 'react';
import {useFirebase} from '@context/global/FirebaseContext';
import {getGroupPermissions, getGroupRole} from '@libs/GroupUtils';
import type {GroupPermissions} from '@libs/GroupUtils';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import CONST from '@src/CONST';
import type {Group, GroupID, GroupListItem, GroupRole} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useGroupSessionsEnabled from './useGroupSessionsEnabled';
import useGroupsEnabled from './useGroupsEnabled';
import useNetwork from './useNetwork';
import useReadOnVisit from './useReadOnVisit';
import useStoredGroup from './useStoredGroup';

/**
 * What a group's screen shows:
 * - `ready`: the group. It can be what was loaded last, without a connection.
 * - `loading`: it's on its way.
 * - `gone`: the user isn't in it, or it's over. One answer for every reason.
 * - `failed`: it didn't come, and `errorKind` says why.
 */
type GroupStatus = 'ready' | 'loading' | 'gone' | 'failed';

type GroupState = {
  /** What to show */
  status: GroupStatus;

  /** The group. Always there when `ready` */
  group: Group | undefined;

  /** Its name and picture from the list, for the header while it loads */
  listItem: GroupListItem | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** What the user is in the group */
  role: GroupRole | undefined;

  /** What they may do in it */
  permissions: GroupPermissions;

  /** Why the last read failed, if it did. The group can be there all the same */
  errorKind: GroupErrorKind | undefined;

  /** Whether the device is offline: every button that changes a group is off */
  isOffline: boolean;

  /** Read it again */
  refresh: () => Promise<void>;
};

/** How the last read of a group ended. */
type ReadResult = {groupID: GroupID; errorKind: GroupErrorKind | undefined};

/**
 * One group, for the screen that shows it (docs/groups.md, 8.2). Reads it every
 * time the screen gets focus, and once a minute while a session is on in it,
 * since nothing announces who joins that session. Components under the screen
 * take the group as a prop, or with `useStoredGroup`, which reads nothing.
 */
function useGroup(groupID: GroupID | undefined): GroupState {
  const isEnabled = useGroupsEnabled();
  const areSessionsEnabled = useGroupSessionsEnabled();
  const isFocused = useIsFocused();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {group, listItem, isStorageRead} = useStoredGroup(groupID);
  const [lastRead, setLastRead] = useState<ReadResult>();

  const refresh = useCallback((): Promise<void> => {
    if (!isEnabled || !groupID) {
      return Promise.resolve();
    }
    return GroupActions.openGroup(groupID)
      .then(() => setLastRead({groupID, errorKind: undefined}))
      .catch((error: unknown) =>
        setLastRead({
          groupID,
          errorKind: GroupActions.getGroupErrorKind(error),
        }),
      );
  }, [isEnabled, groupID]);

  // Not before the stored copy is in: Onyx would put that over an answer that
  // beat it.
  const canRead = isEnabled && !!groupID && isStorageRead;
  useReadOnVisit({
    read: () => {
      refresh();
    },
    readKey: groupID ?? '',
    isEnabled: canRead,
  });

  const isWatching =
    canRead &&
    areSessionsEnabled &&
    isFocused &&
    !isOffline &&
    Object.keys(group?.sessions ?? {}).length > 0;
  useEffect(() => {
    if (!isWatching) {
      return;
    }
    const timer = setInterval(() => {
      refresh();
    }, CONST.GROUP.SESSION_REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, [isWatching, refresh]);

  const read = lastRead?.groupID === groupID ? lastRead : undefined;

  const getStatus = (): GroupStatus => {
    if (!isEnabled || !groupID) {
      return 'gone';
    }
    if (group) {
      return 'ready';
    }
    // A 404 has read the list again by now, and the list doesn't have it.
    const isKnownMissing =
      !!read && (!read.errorKind || read.errorKind === 'not_found');
    if (!listItem && isKnownMissing) {
      return 'gone';
    }
    if (read?.errorKind) {
      return 'failed';
    }
    return isOffline && isStorageRead ? 'failed' : 'loading';
  };
  const status = getStatus();

  return {
    status,
    group,
    listItem,
    userID,
    role: getGroupRole(group, userID),
    permissions: getGroupPermissions(group, userID),
    errorKind:
      read?.errorKind ??
      (status === 'failed' && isOffline ? 'offline' : undefined),
    isOffline,
    refresh,
  };
}

export default useGroup;
export type {GroupState, GroupStatus};
