import React, {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import HomeRequestCard from '@components/HomeRequestCard';
import type {HomeRequest} from '@components/HomeRequestCard';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import {useWaitingNearbyMatches} from '@hooks/useNearbyMatches';
import useNetwork from '@hooks/useNetwork';
import usePendingJoinedInvites from '@hooks/usePendingJoinedInvites';
import usePendingSessionInvites from '@hooks/usePendingSessionInvites';
import {
  getNearbyAcceptText,
  getNearbyDeclineText,
  getNearbyHeading,
  getNearbyLine,
  getNearbySummary,
  getNearbyTitle,
} from '@libs/Nearby/texts';
import Navigation from '@libs/Navigation/Navigation';
import {isSharedSession} from '@libs/SharedSessionUtils';
import * as Nearby from '@userActions/Nearby';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Friends who might be nearby, on Home below the session invites and looking
 * like them (docs/nearby-join.md, 3.3). Join opens the friend's screen, where
 * the real buttons are; "Not now" puts the match away and nobody hears of it.
 */
function NearbyCard() {
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const waiting = useWaitingNearbyMatches();
  const invites = usePendingSessionInvites();
  const joinedInvites = usePendingJoinedInvites();
  const [session] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const [failedFriendID, setFailedFriendID] = useState<UserID>();

  // Somebody who ended the friendship stays without a name: their profile isn't
  // asked for behind their back.
  useMissingProfiles(
    waiting
      .filter(({displayName, isFriend}) => !displayName && isFriend)
      .map(({friendID}) => friendID),
  );

  const dismiss = (friendID: UserID) => {
    setFailedFriendID(undefined);
    Nearby.dismissNearbyMatch(friendID).catch(() =>
      setFailedFriendID(friendID),
    );
  };

  const requests = waiting.map((nearby): HomeRequest => {
    const {friendID, match, displayName, photoUrl} = nearby;
    const title = getNearbyTitle(match, displayName, translate);
    const isOwnSessionShared = isSharedSession(session);
    const acceptText = getNearbyAcceptText(match, translate);
    return {
      id: friendID,
      userID: friendID,
      name: displayName ?? translate('nearbyFriends.match.someone'),
      photoUrl,
      title: getNearbyHeading(match, displayName, translate),
      // A long name would cut off "might be nearby", which is all it says.
      titleLines: 2,
      line: getNearbyLine(match, isOwnSessionShared, translate),
      accessibilityLabel: getNearbySummary(
        match,
        displayName,
        isOwnSessionShared,
        translate,
      ),
      acceptText,
      acceptAccessibilityLabel: `${acceptText}: ${title}`,
      declineAccessibilityLabel: `${getNearbyDeclineText(match, translate)}: ${title}`,
      onAccept: () =>
        Navigation.navigate(ROUTES.NEARBY_MATCH.getRoute(friendID)),
      onDecline: () => dismiss(friendID),
    };
  });
  const hasFailed = waiting.some(({friendID}) => friendID === failedFriendID);

  return (
    <HomeRequestCard
      requests={requests}
      orderAbove={[
        ...invites.map(({sessionId}) => sessionId),
        ...joinedInvites.map(({joined_id: joinedID}) => joinedID),
      ].join()}
      countText={translate('nearbyFriends.match.count', {
        count: requests.length,
      })}
      showLabel={translate('nearbyFriends.match.showAll')}
      hideLabel={translate('nearbyFriends.match.hideAll')}
      isOffline={isOffline}
      errorText={
        hasFailed ? translate('nearbyFriends.match.dismissFailed') : undefined
      }
      testID="nearby-card"
      rowTestID="nearby-match"
    />
  );
}

NearbyCard.displayName = 'NearbyCard';

export default NearbyCard;
