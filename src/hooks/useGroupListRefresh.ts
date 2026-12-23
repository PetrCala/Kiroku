import {useCallback} from 'react';
import {useOnyx} from 'react-native-onyx';
import * as Group from '@userActions/Group';
import ONYXKEYS from '@src/ONYXKEYS';
import useGroupsEnabled from './useGroupsEnabled';
import useNetwork from './useNetwork';

/**
 * Reads the user's groups and invites, for whoever knows a moment when they
 * should be fresh. The callback changes when reading becomes possible (groups
 * switched on, the connection back), so an effect on it catches that too. It
 * does nothing with groups off or offline, and the action makes sure that it's
 * at most once a minute.
 */
function useGroupListRefresh(): () => void {
  const isEnabled = useGroupsEnabled();
  const {isOffline} = useNetwork();
  // Not before the stored list is in: Onyx would put that over an answer that
  // beat it.
  const [, listMeta] = useOnyx(ONYXKEYS.GROUP_LIST);
  const canRead = isEnabled && !isOffline && listMeta.status === 'loaded';

  return useCallback(() => {
    if (!canRead) {
      return;
    }
    Group.refreshGroupList();
  }, [canRead]);
}

export default useGroupListRefresh;
