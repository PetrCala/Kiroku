import {getPendingJoinedInvites} from '@libs/JoinedSessionUtils';
import type {JoinedInvite} from '@src/types/onyx';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import useCurrentUserData from './useCurrentUserData';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';
import useNow from './useNow';

/**
 * The invites to join sessions that the user can still answer, newest first.
 * One goes a week after it was sent, also with the app open. None with joined
 * sessions off.
 */
function usePendingJoinedInvites(): JoinedInvite[] {
  const isEnabled = useJoinedSessionsEnabled();
  const invites = useCurrentUserData()?.joined_invites;
  const now = useNow(isEnabled && !isEmptyObject(invites));
  return isEnabled ? getPendingJoinedInvites(invites, now) : [];
}

export default usePendingJoinedInvites;
