import type {WaitingNotification} from '@libs/NotificationCenter/types';
import useWaitingFriendRequests from './useWaitingFriendRequests';
import useWaitingGroupInvites from './useWaitingGroupInvites';
import useWaitingSessionInvites from './useWaitingSessionInvites';

/**
 * Everything that waits for the user's answer, for the "Waiting for you"
 * section and for the bell's number (docs/notifications.md, N6). One hook per
 * type, each reading the pending data that type already has; add yours here.
 */
function useWaitingNotifications(): WaitingNotification[] {
  const sessionInvites = useWaitingSessionInvites();
  const friendRequests = useWaitingFriendRequests();
  const groupInvites = useWaitingGroupInvites();
  return [...sessionInvites, ...friendRequests, ...groupInvites];
}

export default useWaitingNotifications;
