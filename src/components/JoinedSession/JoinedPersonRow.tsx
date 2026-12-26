import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import SendFriendRequestButton from '@components/Search/SendFriendRequestButton';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getJoinedMemberName} from '@libs/JoinedSessionUtils';
import type {JoinedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type JoinedPersonRowProps = {
  /** The person the row stands for */
  userID: UserID;

  /** The link, which has their name and photo */
  joined: JoinedSession;

  /** What the row says under the name */
  description: string;

  /** Test ID of that line */
  descriptionTestID?: string;

  /** A button at the end of the row, in place of "Add friend" */
  action?: ReactNode;
};

/**
 * Somebody whose session is joined with the user's, or who was asked: their
 * face, their name and where they stand. A shared session's people list has the
 * same rows (`SessionMembersScreen`), with a host in it. Somebody the user isn't
 * friends with has the button the search shows for that.
 */
function JoinedPersonRow({
  userID,
  joined,
  description,
  descriptionTestID,
  action,
}: JoinedPersonRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const userData = useCurrentUserData();
  const currentUserID = auth.currentUser?.uid;
  const canAddFriend =
    !!currentUserID && userID !== currentUserID && !userData?.friends?.[userID];

  return (
    <View
      style={[styles.flexRow, styles.alignItemsCenter, styles.pv2, styles.gap3]}
      testID={`session-member-${userID}`}>
      <SessionMemberAvatar
        photoUrl={joined.member_profiles?.[userID]?.photo_url}
        isHost={false}
        place="list"
      />
      <View style={styles.flex1}>
        <Text style={[styles.textNormal, styles.textStrong]} numberOfLines={2}>
          {getJoinedMemberName(joined, userID) ?? translate('common.unknown')}
        </Text>
        <Text
          style={styles.textLabelSupporting}
          numberOfLines={2}
          testID={descriptionTestID}>
          {description}
        </Text>
      </View>
      {action ??
        (canAddFriend ? (
          <SendFriendRequestButton
            userFrom={currentUserID}
            userTo={userID}
            requestStatus={userData?.friend_requests?.[userID]}
            alreadyAFriend={false}
          />
        ) : null)}
    </View>
  );
}

JoinedPersonRow.displayName = 'JoinedPersonRow';

export default JoinedPersonRow;
export type {JoinedPersonRowProps};
