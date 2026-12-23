import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import * as Friends from '@userActions/Friends';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';

const TYPE = CONST.NOTIFICATIONS.TYPE.FRIEND_REQUEST_RECEIVED;

/** The friend requests the user hasn't answered. */
function useWaitingFriendRequests(): WaitingNotification[] {
  const {translate} = useLocalize();
  const {friend_requests: friendRequests} = useCurrentUserData();
  const [friendsMetadata] = useOnyx(ONYXKEYS.FRIENDS_METADATA);

  return Object.entries(friendRequests ?? {})
    .filter(([, status]) => status === CONST.FRIEND_REQUEST_STATUS.RECEIVED)
    .map(([userID]) => {
      const metadata = friendsMetadata?.[userID];
      return {
        type: TYPE,
        key: `${TYPE}:${userID}`,
        actorID: userID,
        text: translate('notificationCenter.text.friendRequestReceived'),
        route: ROUTES.PROFILE.getRoute(userID),
        accept: {
          text: translate('notificationCenter.accept'),
          accessibilityLabel: translate(
            'notificationCenter.acceptFriendRequestA11y',
          ),
          onPress: () => Friends.acceptFriendRequest(userID),
        },
        decline: {
          accessibilityLabel: translate(
            'notificationCenter.declineFriendRequestA11y',
          ),
          onPress: () => Friends.deleteFriendRequest(userID),
        },
        pendingAction: metadata?.pendingAction,
        errors: metadata?.errors,
        onDismissErrors: () =>
          Friends.clearFriendActionError(
            userID,
            metadata?.pendingAction ?? null,
          ),
      };
    });
}

export default useWaitingFriendRequests;
