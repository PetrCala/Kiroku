import {useState} from 'react';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import {
  getPendingSessionInvites,
  getSessionInviteName,
} from '@libs/SessionInviteUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import declineSessionInvite from '@userActions/SessionInvite';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {Errors} from '@src/types/onyx/OnyxCommon';

const TYPE = CONST.NOTIFICATIONS.TYPE.SESSION_INVITE;

/** The invites to friends' live sessions the user hasn't answered. */
function useWaitingSessionInvites(): WaitingNotification[] {
  const {translate, preferredLocale} = useLocalize();
  const isSharedSessionsEnabled = useSharedSessionsEnabled();
  const userData = useCurrentUserData();
  const [failedDecline, setFailedDecline] = useState<{
    sessionId: DrinkingSessionId;
    errors: Errors;
  } | null>(null);

  if (!isSharedSessionsEnabled) {
    return [];
  }

  // The invite leaves the list at once, and comes back if the server refuses.
  const decline = (invite: PendingSessionInvite) => {
    setFailedDecline(null);
    declineSessionInvite(invite).catch(() =>
      setFailedDecline({
        sessionId: invite.sessionId,
        errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
          'sharedSessionInvites.homeCard.declineFailed',
        ),
      }),
    );
  };

  return getPendingSessionInvites(userData?.session_invites).map(invite => {
    const {sessionId} = invite;
    const sessionName = getSessionInviteName(
      invite,
      userData?.timezone?.selected,
      preferredLocale,
    );
    const route = ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute(sessionId);
    return {
      type: TYPE,
      key: `${TYPE}:${sessionId}`,
      actorID: invite.invited_by,
      text: translate('notificationCenter.text.sessionInvite', {sessionName}),
      route,
      accept: {
        text: translate('sharedSessionInvites.homeCard.join'),
        accessibilityLabel: translate(
          'sharedSessionInvites.homeCard.joinA11y',
          {
            sessionName,
          },
        ),
        onPress: () => Navigation.navigate(route),
        // It only opens the invite screen, so it stays on, as on Home's card.
        needsNetwork: false,
      },
      decline: {
        accessibilityLabel: translate(
          'sharedSessionInvites.homeCard.declineA11y',
          {sessionName},
        ),
        onPress: () => decline(invite),
      },
      needsNetwork: true,
      errors:
        failedDecline?.sessionId === sessionId
          ? failedDecline.errors
          : undefined,
      onDismissErrors: () => setFailedDecline(null),
    };
  });
}

export default useWaitingSessionInvites;
