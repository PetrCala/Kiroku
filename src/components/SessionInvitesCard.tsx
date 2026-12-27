import React, {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useNetwork from '@hooks/useNetwork';
import usePendingJoinedInvites from '@hooks/usePendingJoinedInvites';
import usePendingSessionInvites from '@hooks/usePendingSessionInvites';
import {resolveDayStartHour} from '@libs/DayBoundary';
import Navigation from '@libs/Navigation/Navigation';
import {
  getJoinedInviteName,
  getMissingInviterIDs,
  getSessionInviteName,
  getSessionInviter,
} from '@libs/SessionInviteUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import declineSessionInvite, {
  declineJoinedInvite,
} from '@userActions/SessionInvite';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {Route} from '@src/ROUTES';
import type {JoinedInvite} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import HomeRequestCard from './HomeRequestCard';
import type {HomeRequest} from './HomeRequestCard';

/** An invite to a session: to a shared one, or to join it with the user's. */
type InviteItem = {
  /** The session it's for, or the link */
  id: string;

  /** What the row's test IDs begin with */
  rowTestID: 'session-invite' | 'joined-invite';

  invited_by: string;

  /** Unknown for a few old invites to shared sessions */
  invitedAt: number | undefined;

  sessionName: string;

  /** Where it's answered */
  route: Route;

  /** Takes the invite away at once. Rejects when it's back. */
  decline: () => Promise<void>;
};

function getSharedItem(
  invite: PendingSessionInvite,
  timezone: SelectedTimezone | undefined,
): InviteItem {
  const {sessionId, invited_by: invitedBy, invited_at: invitedAt} = invite;
  return {
    id: sessionId,
    rowTestID: 'session-invite',
    invited_by: invitedBy,
    invitedAt,
    sessionName: getSessionInviteName(invite, timezone),
    route: ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute(sessionId),
    decline: () => declineSessionInvite(invite),
  };
}

function getJoinedItem(
  invite: JoinedInvite,
  dayStartHour: DayStartHour,
): InviteItem {
  return {
    id: invite.joined_id,
    rowTestID: 'joined-invite',
    invited_by: invite.invited_by,
    invitedAt: invite.invited_at,
    sessionName: getJoinedInviteName(invite, dayStartHour),
    route: ROUTES.JOINED_SESSION_INVITE_ACCEPT.getRoute(invite.joined_id),
    decline: () => declineJoinedInvite(invite),
  };
}

/**
 * Invites to friends' live sessions that wait for an answer (RFC §7.2), on
 * Home. Join opens the accept screen, where the friendship confirmation and the
 * move-or-keep choice live.
 *
 * Declining takes the invite off at once and brings it back, with a line
 * saying so, if the server refuses. Renders nothing while shared sessions are
 * off or nothing is pending.
 *
 * Invites to join sessions (docs/joined-sessions.md, 4.4) are rows here too,
 * among the others by when they came, while joined sessions are on.
 */
function SessionInvitesCard() {
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const {isOffline} = useNetwork();
  const [failedDeclineID, setFailedDeclineID] = useState<string | null>(null);

  const sharedInvites = usePendingSessionInvites();
  const joinedInvites = usePendingJoinedInvites();
  const isDayBoundaryOn = useFeatureFlag('DAY_BOUNDARY');
  // Each kind comes newest first; the ones without a time stay last.
  const invites = [
    ...sharedInvites.map(invite =>
      getSharedItem(invite, userData?.timezone?.selected),
    ),
    ...joinedInvites.map(invite =>
      getJoinedItem(
        invite,
        resolveDayStartHour(
          userDataList?.[invite.invited_by]?.preferences,
          isDayBoundaryOn,
        ),
      ),
    ),
  ].sort((a, b) => (b.invitedAt ?? 0) - (a.invitedAt ?? 0));
  // Until an inviter's profile lands, their row is generic.
  useMissingProfiles(getMissingInviterIDs(invites, userDataList));

  const onDecline = (invite: InviteItem) => {
    setFailedDeclineID(null);
    invite.decline().catch(() => {
      setFailedDeclineID(invite.id);
    });
  };

  const requests = invites.map((invite): HomeRequest => {
    const {id, rowTestID, sessionName} = invite;
    const inviter = getSessionInviter(invite, userDataList);
    const name =
      inviter.displayName ?? translate('sharedSessionInvites.homeCard.someone');
    return {
      id,
      rowTestID,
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
      onAccept: () => Navigation.navigate(invite.route),
      onDecline: () => onDecline(invite),
    };
  });
  const hasFailedDecline = invites.some(({id}) => id === failedDeclineID);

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
