import React, {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useNetwork from '@hooks/useNetwork';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import Navigation from '@libs/Navigation/Navigation';
import {
  getMissingInviterIDs,
  getPendingSessionInvites,
  getSessionInviteName,
  getSessionInviter,
} from '@libs/SessionInviteUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import declineSessionInvite from '@userActions/SessionInvite';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId} from '@src/types/onyx';
import HomeRequestCard from './HomeRequestCard';
import type {HomeRequest} from './HomeRequestCard';

/**
 * Invites to friends' live sessions that wait for an answer (RFC §7.2), on
 * Home. Join opens the accept screen, where the friendship confirmation and the
 * move-or-keep choice live.
 *
 * Declining takes the invite off at once and brings it back, with a line
 * saying so, if the server refuses. Renders nothing while shared sessions are
 * off or nothing is pending.
 */
function SessionInvitesCard() {
  const {translate} = useLocalize();
  const isSharedSessionsEnabled = useSharedSessionsEnabled();
  const userData = useCurrentUserData();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const {isOffline} = useNetwork();
  const [failedDeclineID, setFailedDeclineID] =
    useState<DrinkingSessionId | null>(null);

  const invites = isSharedSessionsEnabled
    ? getPendingSessionInvites(userData?.session_invites)
    : [];
  // Until an inviter's profile lands, their row is generic.
  useMissingProfiles(getMissingInviterIDs(invites, userDataList));

  const onDecline = (invite: PendingSessionInvite) => {
    setFailedDeclineID(null);
    declineSessionInvite(invite).catch(() => {
      setFailedDeclineID(invite.sessionId);
    });
  };

  const requests = invites.map((invite): HomeRequest => {
    const {sessionId} = invite;
    const inviter = getSessionInviter(invite, userDataList);
    const sessionName = getSessionInviteName(
      invite,
      userData?.timezone?.selected,
    );
    const name =
      inviter.displayName ?? translate('sharedSessionInvites.homeCard.someone');
    return {
      id: sessionId,
      userID: inviter.userID,
      name,
      photoUrl: inviter.photoUrl,
      title: inviter.displayName
        ? translate('sharedSessionInvites.homeCard.invitedYou', {
            displayName: inviter.displayName,
          })
        : translate('sharedSessionInvites.homeCard.someoneInvitedYou'),
      line: sessionName,
      accessibilityLabel: translate(
        'sharedSessionInvites.homeCard.inviteA11y',
        {displayName: name, sessionName},
      ),
      acceptText: translate('sharedSessionInvites.homeCard.join'),
      acceptAccessibilityLabel: translate(
        'sharedSessionInvites.homeCard.joinA11y',
        {sessionName},
      ),
      declineAccessibilityLabel: translate(
        'sharedSessionInvites.homeCard.declineA11y',
        {sessionName},
      ),
      onAccept: () =>
        Navigation.navigate(
          ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute(sessionId),
        ),
      onDecline: () => onDecline(invite),
    };
  });
  const hasFailedDecline = invites.some(
    invite => invite.sessionId === failedDeclineID,
  );

  return (
    <HomeRequestCard
      requests={requests}
      countText={translate('sharedSessionInvites.homeCard.count', {
        count: invites.length,
      })}
      showLabel={translate('sharedSessionInvites.homeCard.showInvites')}
      hideLabel={translate('sharedSessionInvites.homeCard.hideInvites')}
      isOffline={isOffline}
      errorText={
        hasFailedDecline
          ? translate('sharedSessionInvites.homeCard.declineFailed')
          : undefined
      }
      testID="session-invites-card"
      rowTestID="session-invite"
    />
  );
}

SessionInvitesCard.displayName = 'SessionInvitesCard';

export default SessionInvitesCard;
