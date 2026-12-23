import type {WaitingNotification} from '@libs/NotificationCenter/types';
import useWaitingFriendRequests from './useWaitingFriendRequests';
import useWaitingSessionInvites from './useWaitingSessionInvites';

/**
 * Everything that waits for the user's answer, for the "Waiting for you"
 * section and for the bell's number (docs/notifications.md, N6). One hook per
 * type, each reading the pending data that type already has; add yours here.
 */
function useWaitingNotifications(): WaitingNotification[] {
  const sessionInvites = useWaitingSessionInvites();
  const friendRequests = useWaitingFriendRequests();
  return [...sessionInvites, ...friendRequests];
}

export default useWaitingNotifications;
