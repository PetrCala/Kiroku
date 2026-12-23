import {useOnyx} from 'react-native-onyx';
import {getSortedGroupInvites, getSortedGroups} from '@libs/GroupUtils';
import type {GroupInviteEntry, GroupListEntry} from '@libs/GroupUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import useGroupsEnabled from './useGroupsEnabled';
import useLocalize from './useLocalize';

type GroupListState = {
  /** The user's groups: those with a session on first, then by name */
  groups: GroupListEntry[];

  /** The invites waiting for an answer, the newest first */
  invites: GroupInviteEntry[];

  /**
   * Whether the list was ever read on this device. Until then "no groups" isn't
   * known, so don't offer to start the first one.
   */
  isLoaded: boolean;
};

const NOTHING: GroupListState = {groups: [], invites: [], isLoaded: false};

/**
 * The user's groups and the invites waiting for them, for the Friends tab, the
 * waiting notifications and the chips in a session's invite picker. Asks the
 * server for nothing: `GroupListSync` and the Friends tab keep the list fresh.
 * Empty with groups off.
 */
function useGroupList(): GroupListState {
  const isEnabled = useGroupsEnabled();
  const {preferredLocale} = useLocalize();
  const [list] = useOnyx(ONYXKEYS.GROUP_LIST);
  if (!isEnabled) {
    return NOTHING;
  }
  return {
    groups: getSortedGroups(list, preferredLocale),
    invites: getSortedGroupInvites(list),
    // A change to one group can land before the first read, and it brings only
    // that part.
    isLoaded: !!list?.groups,
  };
}

export default useGroupList;
export type {GroupListState};
