import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import ProfileTouchable from './ProfileTouchable';
import SessionFeedOwner from './SessionFeedOwner';

/** Out to the card's edges, which makes the face 58 across to a finger. */
const FACE_HIT_SLOP = {top: 12, bottom: 6, left: 12, right: 6};

type SessionFeedWhoProps = {
  ownerID: UserID;

  photoUrl: string | undefined;

  /** The owner's name, or "You" */
  name: string;

  /** The session's name and its day */
  description: string;

  isLive: boolean;
  isPrivate: boolean;

  /** Open the owner's profile, from their face or their name */
  onOpenProfile?: (userID: UserID) => void;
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
  onOpenProfile,
}: SessionFeedWhoProps) {
  const styles = useThemeStyles();
  const openProfile = onOpenProfile ? () => onOpenProfile(ownerID) : undefined;

  return (
    <View style={styles.sessionFeedWho}>
      <ProfileTouchable
        onPress={openProfile}
        hitSlop={FACE_HIT_SLOP}
        testID="session-feed-face-button">
        <ProfileImage photoUrl={photoUrl} style={styles.avatarNormal} />
      </ProfileTouchable>
      <View style={styles.flex1}>
        <SessionFeedOwner
          ownerID={ownerID}
          name={name}
          isLive={isLive}
          isPrivate={isPrivate}
          onPressName={openProfile}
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
