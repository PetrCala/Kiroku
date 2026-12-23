import {useState} from 'react';
import useLocalize from '@hooks/useLocalize';
import {useWaitingNearbyMatches} from '@hooks/useNearbyMatches';
import * as ErrorUtils from '@libs/ErrorUtils';
import {getNearbyNotificationType} from '@libs/Nearby/notifications';
import {
  getNearbyAcceptText,
  getNearbyDeclineText,
  getNearbyListText,
} from '@libs/Nearby/texts';
import Navigation from '@libs/Navigation/Navigation';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import * as Nearby from '@userActions/Nearby';
import ROUTES from '@src/ROUTES';
import type {Errors, UserID} from '@src/types/onyx/OnyxCommon';

/**
 * The friends who might be nearby (docs/nearby-join.md). These rows have no
 * record on the server, on purpose: who was near whom is kept in memory only.
 * So the bell's number doesn't count them, and they go when the match does.
 */
function useWaitingNearbyFriends(): WaitingNotification[] {
  const {translate} = useLocalize();
  const waiting = useWaitingNearbyMatches();
  const [failedDecline, setFailedDecline] = useState<{
    friendID: UserID;
    errors: Errors;
  } | null>(null);

  const decline = (friendID: UserID) => {
    setFailedDecline(null);
    Nearby.dismissNearbyMatch(friendID).catch(() =>
      setFailedDecline({
        friendID,
        errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
          'nearbyFriends.match.dismissFailed',
        ),
      }),
    );
  };

  return waiting.map(({friendID, match, displayName, isFriend}) => {
    const type = getNearbyNotificationType(match);
    const route = ROUTES.NEARBY_MATCH.getRoute(friendID);
    const acceptText = getNearbyAcceptText(match, translate);
    return {
      type,
      key: `${type}:${friendID}`,
      // The list fetches the profile of whoever is named here. Somebody who
      // ended the friendship is shown only with what the app still has.
      actorID: isFriend || displayName ? friendID : undefined,
      // The row's first line is the friend's name.
      text: getNearbyListText(match, translate),
      route,
      accept: {
        text: acceptText,
        // The row adds the name to both labels.
        accessibilityLabel: acceptText,
        onPress: () => Navigation.navigate(route),
        // It only opens the friend's screen, which says what needs a connection.
        needsNetwork: false,
      },
      decline: {
        accessibilityLabel: getNearbyDeclineText(match, translate),
        onPress: () => decline(friendID),
      },
      needsNetwork: true,
      errors:
        failedDecline?.friendID === friendID ? failedDecline.errors : undefined,
      onDismissErrors: () => setFailedDecline(null),
    };
  });
}

export default useWaitingNearbyFriends;
