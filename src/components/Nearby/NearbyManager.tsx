import {useEffect} from 'react';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useIsAppVisible from '@hooks/useIsAppVisible';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useNetwork from '@hooks/useNetwork';
import {removeMatch} from '@libs/Nearby/matchesStore';
import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import * as Nearby from '@userActions/Nearby';

/**
 * Runs nearby friends while somebody is signed in, and renders nothing: sends
 * the phone's square while it should be sent, and keeps the matches as current
 * as they need to be (docs/nearby-join.md, 3.2). The rules on when are in
 * `useNearbyFriends`; the timing, the position and the requests are in
 * `actions/Nearby`. It never asks for a permission.
 */
function NearbyManager() {
  const {isOn, liveSessionID, takesPart} = useNearbyFriends();
  const isVisible = useIsAppVisible();
  const {isOffline} = useNetwork();
  const userData = useCurrentUserData();

  // What is known belongs to one session on this device. When that ends,
  // becomes another one, or this is turned off, it goes.
  useEffect(() => {
    if (!isOn || !liveSessionID) {
      return;
    }
    return () => Nearby.forgetNearby();
  }, [isOn, liveSessionID]);

  // Coming to the front, coming back online and starting a session: read what
  // there is. The square takes a few seconds, and may not be due yet.
  const canAsk = isOn && isVisible && !isOffline;
  useEffect(() => {
    if (!canAsk || !liveSessionID) {
      return;
    }
    Nearby.readNearbyMatches();
  }, [canAsk, liveSessionID]);

  const canSend = canAsk && takesPart;
  useEffect(() => {
    if (!canSend || !liveSessionID) {
      return;
    }
    return Nearby.startSendingPings(liveSessionID);
  }, [canSend, liveSessionID]);

  // A session invite from a friend takes the place of their match, for good:
  // declining the invite doesn't bring the match back.
  const inviterKey = getPendingSessionInvites(userData?.session_invites)
    .map(invite => invite.invited_by)
    .join(',');
  useEffect(() => {
    inviterKey.split(',').filter(Boolean).forEach(removeMatch);
  }, [inviterKey]);

  return null;
}

NearbyManager.displayName = 'NearbyManager';

export default NearbyManager;
