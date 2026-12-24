import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import useCurrentUserData from './useCurrentUserData';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

/** The session invites that wait on Home. None while shared sessions are off. */
function usePendingSessionInvites(): PendingSessionInvite[] {
  const isSharedSessionsEnabled = useSharedSessionsEnabled();
  const userData = useCurrentUserData();
  return isSharedSessionsEnabled
    ? getPendingSessionInvites(userData?.session_invites)
    : [];
}

export default usePendingSessionInvites;
