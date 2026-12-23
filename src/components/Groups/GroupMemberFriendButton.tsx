import React from 'react';
import Button from '@components/Button';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {acceptFriendRequest, sendFriendRequest} from '@userActions/Friends';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type GroupMemberFriendButtonProps = {
  /** Somebody in the group who isn't the user's friend */
  userID: UserID;

  /** Their name, for a screen reader */
  name: string;
};

/**
 * Befriending somebody met in a group: ask, answer the request they sent, or
 * wait for them to answer. The same requests as from the search, so they work
 * without a connection too.
 */
function GroupMemberFriendButton({userID, name}: GroupMemberFriendButtonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const requestStatus = userData?.friend_requests?.[userID];

  if (requestStatus === CONST.FRIEND_REQUEST_STATUS.SENT) {
    return (
      <Text
        style={styles.groupRowDetail}
        numberOfLines={1}
        testID={`group-member-requested-${userID}`}>
        {translate('groups.members.requestSent')}
      </Text>
    );
  }
  if (requestStatus === CONST.FRIEND_REQUEST_STATUS.RECEIVED) {
    const text = translate('groups.members.acceptRequest');
    return (
      <Button
        success
        small
        text={text}
        accessibilityLabel={`${text}, ${name}`}
        onPress={() => acceptFriendRequest(userID)}
        shouldUseAutoHitSlop
        testID={`group-member-accept-${userID}`}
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
      testID={`group-member-add-${userID}`}
    />
  );
}

GroupMemberFriendButton.displayName = 'GroupMemberFriendButton';

export default GroupMemberFriendButton;
