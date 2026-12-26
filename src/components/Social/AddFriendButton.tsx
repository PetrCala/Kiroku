import React, {useCallback} from 'react';
import {View} from 'react-native';
import type {OnyxEntry} from 'react-native-onyx';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {isBlocked} from '@libs/BlockUtils';
import {hasRequestFailed} from '@libs/FriendUtils';
import * as Friends from '@userActions/Friends';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FriendsMetadata} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

type AddFriendButtonProps = {
  /** Whose profile it's on. Not the signed-in user's own */
  userID: UserID;

  /** Their name, for a screen reader */
  name: string;
};

/**
 * "Add friend" on a stranger's profile, which a card of friend suggestions leads
 * to (docs/friend-suggestions.md, 5). Nothing for a friend, for somebody blocked
 * or for one who has asked first: they're answered with `FriendRequestAnswer`.
 */
function AddFriendButton({userID, name}: AddFriendButtonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isEnabled = useFeatureFlag('FRIEND_SUGGESTIONS');
  const user = useCurrentUserData();
  const selector = useCallback(
    (data: OnyxEntry<FriendsMetadata>) => data?.[userID],
    [userID],
  );
  const [metadata] = useOnyx(ONYXKEYS.FRIENDS_METADATA, {selector});
  const request = user.friend_requests?.[userID];

  // The user's own data comes first: before it's in, everybody is a stranger.
  if (
    !isEnabled ||
    isEmptyObject(user) ||
    !!user.friends?.[userID] ||
    isBlocked(user.blocked, userID) ||
    request === CONST.FRIEND_REQUEST_STATUS.RECEIVED
  ) {
    return null;
  }
  // A refused request is there to be sent again.
  const isSent = !!request && !hasRequestFailed(metadata);

  return (
    <OfflineWithFeedback
      pendingAction={metadata?.pendingAction}
      errors={metadata?.errors}
      onClose={() =>
        Friends.clearFriendActionError(userID, metadata?.pendingAction ?? null)
      }
      shouldDisableOpacity={!isSent}
      style={[styles.ph2, styles.pt4]}
      errorRowStyles={styles.mt2}>
      {isSent ? (
        <View style={styles.addFriendSent}>
          <Text style={styles.textSupporting}>
            {translate('friendSuggestions.requestSent')}
          </Text>
        </View>
      ) : (
        <Button
          add
          text={translate('friendSuggestions.addFriend')}
          accessibilityLabel={translate('friendSuggestions.addPerson', {
            displayName: name,
          })}
          onPress={() => Friends.sendFriendRequest(userID)}
          testID="profile-add-friend"
        />
      )}
    </OfflineWithFeedback>
  );
}

AddFriendButton.displayName = 'AddFriendButton';

export default AddFriendButton;
