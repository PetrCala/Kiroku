import {useEffect} from 'react';
import {useOnyx} from 'react-native-onyx';
import {normalizeGroupCode} from '@libs/GroupUtils';
import * as FriendInvite from '@userActions/FriendInvite';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import useGroupsEnabled from './useGroupsEnabled';

/**
 * Keeps a group's link through sign-in and onboarding, for the screen it opens.
 * Signed out, the code is remembered, and `PendingFriendInviteGuard` brings the
 * user back. Signed in, they are back, so it's forgotten. A stash for another
 * link stays for the guard.
 *
 * @param code - the link's code, normalized. `undefined` when the screen shows
 *   an invite, or the link held no code
 */
function useGroupLinkStash(code: string | undefined, isSignedIn: boolean) {
  const isEnabled = useGroupsEnabled();
  const [pendingInvite] = useOnyx(ONYXKEYS.PENDING_FRIEND_INVITE);

  const shouldStash = isEnabled && !isSignedIn && !!code;
  useEffect(() => {
    if (!shouldStash || !code) {
      return;
    }
    FriendInvite.stashPendingInvite(
      code,
      CONST.FRIEND_INVITE.PENDING_KIND.GROUP,
    );
  }, [shouldStash, code]);

  const isPendingHere =
    isSignedIn &&
    !!code &&
    pendingInvite?.kind === CONST.FRIEND_INVITE.PENDING_KIND.GROUP &&
    normalizeGroupCode(pendingInvite.code) === code;
  useEffect(() => {
    if (!isPendingHere) {
      return;
    }
    FriendInvite.clearPendingInvite();
  }, [isPendingHere]);
}

export default useGroupLinkStash;
