import React, {useCallback} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import Button from '@components/Button';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {isBlocked} from '@libs/BlockUtils';
import {hasRequestFailed} from '@libs/FriendUtils';
import {
  acceptFriendRequest,
  clearFriendActionError,
  sendFriendRequest,
} from '@userActions/Friends';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FriendsMetadata} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

type JoinedFriendRowProps = {
  /** Somebody in the user's link, or asked to join it */
  userID: UserID;

  /** Their name, for a screen reader */
  name: string;

  /** Who they are */
  children: ReactNode;

  style?: StyleProp<ViewStyle>;

  /** For the line under the row when a request was refused */
  errorRowStyles?: StyleProp<ViewStyle>;

  testID?: string;
};

/**
 * A row about somebody the user may not be friends with. It then ends with a way
 * to ask them, to accept what they've asked, or where that stands, as in a crew's
 * list of people (`GroupMemberFriendButton`). A friend's has nothing more on it.
 */
function JoinedFriendRow({
  userID,
  name,
  children,
  style,
  errorRowStyles,
  testID,
}: JoinedFriendRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const user = useCurrentUserData();
  const selector = useCallback(
    (data: OnyxEntry<FriendsMetadata>) => data?.[userID],
    [userID],
  );
  const [stored] = useOnyx(ONYXKEYS.FRIENDS_METADATA, {selector});
  // Before the user's own data is in, everybody would be a stranger.
  const isStranger =
    !isEmptyObject(user) &&
    userID !== auth.currentUser?.uid &&
    !user.friends?.[userID] &&
    !isBlocked(user.blocked, userID);
  const metadata = isStranger ? stored : undefined;
  const request = user.friend_requests?.[userID];
  // A request that was refused is there to be sent again.
  const hasFailed = hasRequestFailed(metadata);

  const renderAction = () => {
    if (request === CONST.FRIEND_REQUEST_STATUS.SENT && !hasFailed) {
      return (
        <Text
          style={[styles.mutedTextLabel, styles.flexShrink0]}
          numberOfLines={1}
          testID={`joined-friend-requested-${userID}`}>
          {translate('groups.members.requestSent')}
        </Text>
      );
    }
    if (request === CONST.FRIEND_REQUEST_STATUS.RECEIVED) {
      const text = translate('groups.members.acceptRequest');
      return (
        <Button
          success
          small
          text={text}
          accessibilityLabel={`${text}, ${name}`}
          onPress={() => acceptFriendRequest(userID)}
          // They're friends only once the server has said so.
          isDisabled={
            !!metadata?.pendingAction && isEmptyObject(metadata.errors)
          }
          shouldUseAutoHitSlop
          testID={`joined-friend-accept-${userID}`}
        />
      );
    }
    return (
      <Button
        small
        text={translate('groups.members.addFriend')}
        accessibilityLabel={translate('groups.members.addFriendA11y', {
          displayName: name,
        })}
        onPress={() => sendFriendRequest(userID)}
        shouldUseAutoHitSlop
        testID={`joined-friend-add-${userID}`}
      />
    );
  };

  return (
    <OfflineWithFeedback
      pendingAction={metadata?.pendingAction}
      errors={metadata?.errors}
      onClose={() =>
        clearFriendActionError(userID, metadata?.pendingAction ?? null)
      }
      shouldDisableOpacity={hasFailed}
      shouldDisableStrikeThrough
      shouldHideOnDelete={false}
      errorRowStyles={errorRowStyles}>
      <View style={style} testID={testID}>
        {children}
        {isStranger ? renderAction() : null}
      </View>
    </OfflineWithFeedback>
  );
}

JoinedFriendRow.displayName = 'JoinedFriendRow';

export default JoinedFriendRow;
