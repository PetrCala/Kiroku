import React, {useEffect, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import ForegroundBanner from '@components/PushNotifications/ForegroundBanner';
import useLocalize from '@hooks/useLocalize';
import {useWaitingNearbyMatches} from '@hooks/useNearbyMatches';
import {
  announceNotices,
  getNoticeKey,
  getShownNotices,
  hideNotices,
  subscribeToNotices,
} from '@libs/Nearby/notifications';
import {getNearbyHeading, getNearbyLine} from '@libs/Nearby/texts';
import Navigation from '@libs/Navigation/Navigation';
import {isSharedSession} from '@libs/SharedSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {Route} from '@src/ROUTES';
import type {UserID} from '@src/types/onyx/OnyxCommon';

const SEPARATOR = ',';

/** Whether the user is looking at a card or a screen that says the same. */
function isInView(friendID: UserID | undefined): boolean {
  // The bare address of the web app is Home too.
  const current =
    Navigation.getActiveRoute().replace(/^\//, '').split('?')[0] || ROUTES.HOME;
  const routes: Route[] = [ROUTES.HOME];
  if (friendID) {
    routes.push(ROUTES.NEARBY_MATCH.getRoute(friendID));
  }
  return routes.some(route => route === current);
}

/**
 * Says that a friend might be nearby over any screen but Home, which has the
 * card, and that friend's own screen. Unlike the push it can say who, because
 * it takes an unlocked app to see it. It works where there is no push: on web,
 * and with that switch off.
 *
 * Each notice gets one chance. One that arrives while the user is looking at
 * Home has been seen there.
 */
function NearbyBanner() {
  const {translate} = useLocalize();
  const waiting = useWaitingNearbyMatches().filter(({match}) => !match.ended);
  const [session] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const shownNotices = useSyncExternalStore(
    subscribeToNotices,
    getShownNotices,
  );

  const noticeKeys = waiting
    .map(({friendID, match}) => getNoticeKey(friendID, match))
    .join(SEPARATOR);
  const onlyFriendID = waiting.length === 1 ? waiting[0].friendID : undefined;
  useEffect(() => {
    announceNotices(
      noticeKeys.split(SEPARATOR).filter(Boolean),
      isInView(onlyFriendID),
    );
  }, [noticeKeys, onlyFriendID]);

  // A match that is over or answered takes its banner along.
  const shown = waiting.filter(({friendID, match}) =>
    shownNotices.includes(getNoticeKey(friendID, match)),
  );
  if (shown.length === 0) {
    return null;
  }

  const [first] = shown;
  const isSingle = shown.length === 1;

  return (
    <ForegroundBanner
      shownFor={shownNotices}
      title={
        isSingle
          ? getNearbyHeading(first.match, first.displayName, translate)
          : translate('nearbyFriends.match.count', {count: shown.length})
      }
      body={
        isSingle
          ? getNearbyLine(first.match, isSharedSession(session), translate)
          : shown
              .map(
                ({displayName}) =>
                  displayName ?? translate('nearbyFriends.match.someone'),
              )
              .join(', ')
      }
      onPress={() => {
        hideNotices();
        Navigation.navigate(
          isSingle ? ROUTES.NEARBY_MATCH.getRoute(first.friendID) : ROUTES.HOME,
        );
      }}
      onHide={hideNotices}
      testID="nearby-banner"
    />
  );
}

NearbyBanner.displayName = 'NearbyBanner';

export default NearbyBanner;
