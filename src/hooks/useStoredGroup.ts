import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import {isGroupLoaded} from '@libs/GroupUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Group, GroupID, GroupListItem} from '@src/types/onyx';
import useGroupsEnabled from './useGroupsEnabled';
import useHasReadOnyx from './useHasReadOnyx';

type StoredGroup = {
  /** The group, once it's loaded, and only while the user is in it */
  group: Group | undefined;

  /** The group as the list has it: there before the group itself is */
  listItem: GroupListItem | undefined;

  /** Whether what the device holds has been read, so a missing group is missing */
  isStorageRead: boolean;
};

/** Stands in for an id that isn't there. A bare prefix would be every group. */
const NO_GROUP = 'none';

/**
 * One group as this device holds it, for components under a screen that reads
 * it with `useGroup`. Asks the server for nothing. A group that isn't in the
 * user's list is no group, whatever is still stored about it.
 */
function useStoredGroup(groupID: GroupID | undefined): StoredGroup {
  const isEnabled = useGroupsEnabled();
  const [list, listMeta] = useOnyx(ONYXKEYS.GROUP_LIST);
  const groupKey =
    `${ONYXKEYS.COLLECTION.GROUP}${groupID ?? NO_GROUP}` as const;
  const [group, groupMeta] = useOnyx(groupKey);
  // `status` is there a render earlier. But once the server has emptied the
  // group under an open page, it says `loading` to the next one for good.
  const hasRead = useHasReadOnyx(
    useMemo(() => [ONYXKEYS.GROUP_LIST, groupKey], [groupKey]),
  );
  const listItem = isEnabled && groupID ? list?.groups?.[groupID] : undefined;
  return {
    group: listItem && isGroupLoaded(group) ? group : undefined,
    listItem,
    isStorageRead:
      hasRead ||
      (listMeta.status === 'loaded' && groupMeta.status === 'loaded'),
  };
}

export default useStoredGroup;
export {NO_GROUP};
export type {StoredGroup};
