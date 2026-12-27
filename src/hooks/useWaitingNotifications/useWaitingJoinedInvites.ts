import {useState} from 'react';
import {useUserData} from '@components/OnyxProvider';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import usePendingJoinedInvites from '@hooks/usePendingJoinedInvites';
import {resolveDayStartHour} from '@libs/DayBoundary';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import {getJoinedInviteName} from '@libs/SessionInviteUtils';
import {declineJoinedInvite} from '@userActions/SessionInvite';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {JoinedInvite, JoinedSessionId} from '@src/types/onyx';
import type {Errors} from '@src/types/onyx/OnyxCommon';

const TYPE = CONST.NOTIFICATIONS.TYPE.JOINED_INVITE;

/**
 * The invites to join sessions the user hasn't answered, for an evening that is
 * going on or over. None with joined sessions off.
 */
function useWaitingJoinedInvites(): WaitingNotification[] {
  const {translate, preferredLocale} = useLocalize();
  const invites = usePendingJoinedInvites();
  const userDataList = useUserData();
  const isDayBoundaryOn = useFeatureFlag('DAY_BOUNDARY');
  const [failedDecline, setFailedDecline] = useState<{
    joinedID: JoinedSessionId;
    errors: Errors;
  } | null>(null);

  // The invite leaves the list at once, and comes back if the server refuses.
  const decline = (invite: JoinedInvite) => {
    setFailedDecline(null);
    declineJoinedInvite(invite).catch(() =>
      setFailedDecline({
        joinedID: invite.joined_id,
        errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
          'sharedSessionInvites.homeCard.declineFailed',
        ),
      }),
    );
  };

  return invites.map(invite => {
    const {joined_id: joinedID, invited_by: actorID} = invite;
    const sessionName = getJoinedInviteName(
      invite,
      resolveDayStartHour(
        userDataList?.[actorID]?.preferences,
        isDayBoundaryOn,
      ),
      preferredLocale,
    );
    const route = ROUTES.JOINED_SESSION_INVITE_ACCEPT.getRoute(joinedID);
    return {
      type: TYPE,
      key: `${TYPE}:${joinedID}`,
      actorID,
      text: translate('notificationCenter.text.sessionInvite', {sessionName}),
      route,
      accept: {
        text: translate('sharedSessionInvites.homeCard.join'),
        accessibilityLabel: translate(
          'sharedSessionInvites.homeCard.joinA11y',
          {sessionName},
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
        failedDecline?.joinedID === joinedID ? failedDecline.errors : undefined,
      onDismissErrors: () => setFailedDecline(null),
    };
  });
}

export default useWaitingJoinedInvites;
