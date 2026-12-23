import {useEffect} from 'react';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import useGroupListRefresh from '@hooks/useGroupListRefresh';
import NetworkConnection from '@libs/NetworkConnection';

/**
 * Keeps the user's groups and invites fresh (docs/groups.md, 8.2): read when the
 * app opens, when the connection or the realtime channel comes back, when the
 * app returns to the front, and when groups are switched on remotely. The
 * Friends tab adds its own focus.
 *
 * Renders nothing, and asks for nothing with groups off.
 */
function GroupListSync() {
  const readList = useGroupListRefresh();

  useEffect(readList, [readList]);
  useEffect(() => NetworkConnection.onReconnect(readList), [readList]);
  useAppFocusEvent(readList);

  return null;
}

GroupListSync.displayName = 'GroupListSync';

export default GroupListSync;
