import {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useLocalize from '@hooks/useLocalize';
import {useWaitingNearbyMatches} from '@hooks/useNearbyMatches';
import * as ErrorUtils from '@libs/ErrorUtils';
import {getNearbyNotificationType} from '@libs/Nearby/notifications';
import {
  getNearbyAcceptText,
  getNearbyListText,
  getNearbySummary,
  getNearbyTitle,
} from '@libs/Nearby/texts';
import Navigation from '@libs/Navigation/Navigation';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import {isSharedSession} from '@libs/SharedSessionUtils';
import * as Nearby from '@userActions/Nearby';
import ONYXKEYS from '@src/ONYXKEYS';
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
  const [session] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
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
    const title = getNearbyTitle(match, displayName, translate);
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
        text: getNearbyAcceptText(match, translate),
        accessibilityLabel: getNearbySummary(
          match,
          displayName,
          isSharedSession(session),
          translate,
        ),
        onPress: () => Navigation.navigate(route),
      },
      decline: {
        accessibilityLabel: `${translate('nearbyFriends.match.notNow')}: ${title}`,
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
