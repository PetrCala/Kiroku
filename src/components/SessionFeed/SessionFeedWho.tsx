import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import SessionFeedOwner from './SessionFeedOwner';

type SessionFeedWhoProps = {
  ownerID: UserID;

  photoUrl: string | undefined;

  /** The owner's name, or "You" */
  name: string;

  /** The session's name and its day */
  description: string;

  isLive: boolean;
  isPrivate: boolean;
};

/**
 * The top row of a feed card: whose session, its name and its day, and whether
 * it's running or kept private.
 */
function SessionFeedWho({
  ownerID,
  photoUrl,
  name,
  description,
  isLive,
  isPrivate,
}: SessionFeedWhoProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.sessionFeedWho}>
      <ProfileImage photoUrl={photoUrl} style={styles.avatarNormal} />
      <View style={styles.flex1}>
        <SessionFeedOwner
          ownerID={ownerID}
          name={name}
          isLive={isLive}
          isPrivate={isPrivate}
        />
        <Text style={styles.mutedTextLabel} numberOfLines={1}>
          {description}
        </Text>
      </View>
    </View>
  );
}

SessionFeedWho.displayName = 'SessionFeedWho';

export default SessionFeedWho;
