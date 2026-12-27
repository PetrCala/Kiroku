import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getJoinedMemberName} from '@libs/JoinedSessionUtils';
import type {JoinedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import JoinedFriendRow from './JoinedFriendRow';

type JoinedPersonRowProps = {
  /** The person the row stands for */
  userID: UserID;

  /** The link, which has their name and photo */
  joined: JoinedSession;

  /** What the row says under the name */
  description: string;

  /** A button at the end of the row, in place of "Add friend" */
  action?: ReactNode;

  /** As on the live screen's "Together" tab, in line with the rows there */
  isCompact?: boolean;
};

/**
 * Somebody who was asked to join their session with the user's: their face, their
 * name and where they stand. A shared session's people list has the same rows
 * (`SessionMembersScreen`), with a host in it. Without a button of its own it has
 * the one to become friends, for somebody who isn't one.
 */
function JoinedPersonRow({
  userID,
  joined,
  description,
  action,
  isCompact = false,
}: JoinedPersonRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const photoURL = joined.member_profiles?.[userID]?.photo_url;
  const name =
    getJoinedMemberName(joined, userID) ?? translate('common.unknown');
  const style = isCompact
    ? [styles.joinedPageOther, styles.pv1]
    : [styles.flexRow, styles.alignItemsCenter, styles.pv2, styles.gap3];
  const testID = `session-member-${userID}`;
  const person = (
    <>
      {isCompact ? (
        <ProfileImage photoUrl={photoURL} style={styles.avatarSmallNormal} />
      ) : (
        <SessionMemberAvatar photoUrl={photoURL} isHost={false} place="list" />
      )}
      <View style={styles.flex1}>
        <Text style={[styles.textNormal, styles.textStrong]} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.textLabelSupporting} numberOfLines={2}>
          {description}
        </Text>
      </View>
    </>
  );

  return action ? (
    <View style={style} testID={testID}>
      {person}
      {action}
    </View>
  ) : (
    <JoinedFriendRow
      userID={userID}
      name={name}
      style={style}
      errorRowStyles={isCompact ? [styles.ph3, styles.pb2] : styles.pb2}
      testID={testID}>
      {person}
    </JoinedFriendRow>
  );
}

JoinedPersonRow.displayName = 'JoinedPersonRow';

export default JoinedPersonRow;
export type {JoinedPersonRowProps};
